// Provider adapter. Every configured provider is used, in order: Gemini, then Groq, then OpenRouter.
// If one errors, times out or answers nothing, the next one is tried. If all fail the call throws,
// and callers fall back to their built-in answers, so the live feed never waits on an LLM.
export function makeLlm(env = process.env, fetchImpl = globalThis.fetch, now = Date.now) {
  const single = [env.GEMINI_API_KEY, env.GROQ_API_KEY, env.OPENROUTER_API_KEY].filter(Boolean).length === 1;
  const pick = (own, dflt) => env[own] || (single && env.LLM_MODEL) || dflt;
  const providers = [];
  if (env.GEMINI_API_KEY) providers.push({ name: 'gemini', key: env.GEMINI_API_KEY, model: pick('GEMINI_MODEL', 'gemini-flash-lite-latest') });
  if (env.GROQ_API_KEY) providers.push({ name: 'groq', key: env.GROQ_API_KEY, url: 'https://api.groq.com/openai/v1/chat/completions', model: pick('GROQ_MODEL', 'openai/gpt-oss-20b') });
  if (env.OPENROUTER_API_KEY) providers.push({ name: 'openrouter', key: env.OPENROUTER_API_KEY, url: 'https://openrouter.ai/api/v1/chat/completions', model: pick('OPENROUTER_MODEL', 'meta-llama/llama-3.1-8b-instruct') });
  if (!providers.length) return null;

  const ask = async (p, { system, user, json, maxTokens, timeoutMs }) => {
    const signal = AbortSignal.timeout(timeoutMs);
    if (p.name === 'gemini') {
      const r = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${p.model}:generateContent`, {
        method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': p.key },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { maxOutputTokens: maxTokens, temperature: 0.4, thinkingConfig: /gemini-2/.test(p.model) ? { thinkingBudget: 0 } : { thinkingLevel: 'minimal' }, ...(json ? { responseMimeType: 'application/json' } : {}) } }),
      });
      if (!r.ok) throw Object.assign(new Error(`gemini ${r.status}`), { status: r.status });
      return (await r.json()).candidates?.[0]?.content?.parts?.map((x) => x.text ?? '').join('') || null;
    }
    const r = await fetchImpl(p.url, {
      method: 'POST', signal, headers: { 'content-type': 'application/json', authorization: `Bearer ${p.key}` },
      body: JSON.stringify({ model: p.model, max_tokens: maxTokens + (p.name === 'groq' ? 400 : 0), temperature: 0.4, ...(p.name === 'groq' ? { reasoning_effort: 'low' } : {}), messages: [{ role: 'system', content: system }, { role: 'user', content: user }], ...(json ? { response_format: { type: 'json_object' } } : {}) }),
    });
    if (!r.ok) throw Object.assign(new Error(`${p.name} ${r.status}`), { status: r.status });
    return (await r.json()).choices?.[0]?.message?.content ?? null;
  };

  const fn = async ({ system, user, json = false, maxTokens = 150, timeoutMs = 4000 }) => {
    let last = new Error('no llm provider answered');
    for (const p of providers) {
      if (now() < (p.restUntil ?? 0)) continue; // out of quota a moment ago: asking again only wastes time
      try { const out = await ask(p, { system, user, json, maxTokens, timeoutMs }); if (out) return out; last = new Error(`${p.name} returned nothing`); }
      catch (e) { last = e; if (e.status === 429) p.restUntil = now() + 60_000; }
    }
    throw last;
  };
  fn.provider = providers.map((p) => p.name).join('+');
  return fn;
}
