// Provider adapter. Every configured provider is used, in order: Gemini, then Groq, then OpenRouter.
// If one errors, times out or answers nothing, the next one is tried. If all fail the call throws,
// and callers fall back to their built-in answers, so the live feed never waits on an LLM.
export function makeLlm(env = process.env, fetchImpl = globalThis.fetch, now = Date.now) {
  const single = [env.GEMINI_API_KEY, env.GROQ_API_KEY, env.OPENROUTER_API_KEY].filter(Boolean).length === 1;
  const pick = (own, dflt) => env[own] || (single && env.LLM_MODEL) || dflt;
  const providers = [];
  if (env.GEMINI_API_KEY) providers.push({ name: 'gemini', key: env.GEMINI_API_KEY, model: pick('GEMINI_MODEL', 'gemini-flash-lite-latest') });
  if (env.GROQ_API_KEY) providers.push({ name: 'groq', key: env.GROQ_API_KEY, url: 'https://api.groq.com/openai/v1/chat/completions', model: pick('GROQ_MODEL', 'openai/gpt-oss-20b') });
  if (env.OPENROUTER_API_KEY) providers.push({ name: 'openrouter', key: env.OPENROUTER_API_KEY, url: 'https://openrouter.ai/api/v1/chat/completions', model: pick('OPENROUTER_MODEL', 'openrouter/free') });
  if (!providers.length) return null;
  // Free daily limits are counted per model, so a second model from the same company doubles the day's allowance.
  const SPARE = { gemini: 'gemini-3.1-flash-lite', groq: 'openai/gpt-oss-120b' }, names = providers.map((p) => p.name).join('+');
  providers.push(...providers.filter((p) => SPARE[p.name] && SPARE[p.name] !== p.model).map((p) => ({ ...p, model: SPARE[p.name] })));
  // A model made for safety checks, with its own allowance. Only the chat check uses it.
  if (env.GROQ_API_KEY) providers.push({ ...providers.find((p) => p.name === 'groq'), model: 'openai/gpt-oss-safeguard-20b', lane: 'moderate' });
  const failed = async (p, r) => { const said = JSON.stringify(await r.json().catch(() => '')); return Object.assign(new Error(`${p.name} ${r.status}`), { status: r.status, day: r.status === 429 && /per ?day|\bRPD\b/i.test(said), badKey: [401, 403].includes(r.status) || /api.?key.?(not.?valid|invalid)/i.test(said) }); };
  // What happened the last time each model was asked, for the admin page.
  const DAY = 86_400_000, note = (p, state) => { p.state = state; p.at = now(); if (state === 'working') p.restUntil = 0; };
  const wentWrong = (p, e) => { note(p, e.status === 429 ? (e.day ? 'limit' : 'busy') : e.badKey ? 'key' : 'trouble'); if (e.status === 429) p.restUntil = now() + (e.day ? 15 * 60_000 : 60_000); };

  const ask = async (p, { system, user, json, maxTokens, timeoutMs }) => {
    const signal = AbortSignal.timeout(timeoutMs);
    if (p.name === 'gemini') {
      const r = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${p.model}:generateContent`, {
        method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': p.key },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { maxOutputTokens: maxTokens, temperature: 0.4, thinkingConfig: /gemini-2/.test(p.model) ? { thinkingBudget: 0 } : { thinkingLevel: 'minimal' }, ...(json ? { responseMimeType: 'application/json' } : {}) } }),
      });
      if (!r.ok) throw await failed(p, r);
      return (await r.json()).candidates?.[0]?.content?.parts?.map((x) => x.text ?? '').join('') || null;
    }
    const r = await fetchImpl(p.url, {
      method: 'POST', signal, headers: { 'content-type': 'application/json', authorization: `Bearer ${p.key}` },
      body: JSON.stringify({ model: p.model, max_tokens: maxTokens + (p.name === 'groq' ? 400 : 0), temperature: 0.4, ...(p.name === 'groq' ? { reasoning_effort: 'low' } : {}), messages: [{ role: 'system', content: system }, { role: 'user', content: user }], ...(json ? { response_format: { type: 'json_object' } } : {}) }),
    });
    if (!r.ok) throw await failed(p, r);
    return (await r.json()).choices?.[0]?.message?.content ?? null;
  };

  const fn = async ({ system, user, json = false, maxTokens = 150, timeoutMs = 4000, lane = null }) => {
    let last = new Error('no llm provider answered');
    for (const p of [...(lane ? providers.filter((x) => x.lane === lane) : []), ...providers.filter((x) => !x.lane)]) {
      if (now() < (p.restUntil ?? 0)) continue; // out of quota a moment ago: asking again only wastes time
      try { const out = await ask(p, { system, user, json, maxTokens, timeoutMs }); if (out) { note(p, 'working'); return out; } last = new Error(`${p.name} returned nothing`); note(p, 'trouble'); }
      catch (e) { last = e; wentWrong(p, e); }
    }
    throw last;
  };
  fn.provider = names;
  const COMPANY = { gemini: 'Google Gemini', groq: 'Groq', openrouter: 'OpenRouter' };
  /** 'working', 'limit' (free day used up), 'busy' (asked too fast), 'key' (key refused), 'trouble' (no answer) or 'unused' (not asked since the start, or its limit has run out since). */
  fn.status = () => providers.map((p) => {
    const over = (p.state === 'busy' && now() >= p.restUntil) || (p.state === 'limit' && now() - p.at >= DAY), state = over ? 'unused' : p.state ?? 'unused';
    return { model: p.model, company: COMPANY[p.name], job: p.lane ? 'chat' : 'writing', state, ready: state === 'working' || state === 'unused', at: p.at ?? null };
  });
  /** Asks every model for one word, resting or not. It costs one request of each model's allowance. */
  fn.check = () => Promise.all(providers.map((p) => ask(p, { system: 'Answer with one word.', user: 'Say ok', maxTokens: 20, timeoutMs: 8000 }).then(() => note(p, 'working'), (e) => wentWrong(p, e))));
  return fn;
}

/** Splits the free daily allowance between jobs, so visitors asking questions cannot use up what the live match needs. `may(job)` counts one request. */
export function dailyShares(limits, now = Date.now) {
  let day = null, used = {};
  return (job) => { const d = Math.floor(now() / 86_400_000); if (d !== day) { day = d; used = {}; } if (!Object.hasOwn(limits, job)) return true; if ((used[job] ?? 0) >= limits[job]) return false; used[job] = (used[job] ?? 0) + 1; return true; };
}
