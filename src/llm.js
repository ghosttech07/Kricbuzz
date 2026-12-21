// Provider adapter: Gemini, Groq or OpenRouter (first configured wins). Returns null when none is configured.
export function makeLlm(env = process.env) {
  let cfg = null;
  if (env.GEMINI_API_KEY) cfg = { kind: 'gemini', key: env.GEMINI_API_KEY, model: env.LLM_MODEL || 'gemini-2.0-flash' };
  else if (env.GROQ_API_KEY) cfg = { kind: 'openai', key: env.GROQ_API_KEY, url: 'https://api.groq.com/openai/v1/chat/completions', model: env.LLM_MODEL || 'llama-3.1-8b-instant' };
  else if (env.OPENROUTER_API_KEY) cfg = { kind: 'openai', key: env.OPENROUTER_API_KEY, url: 'https://openrouter.ai/api/v1/chat/completions', model: env.LLM_MODEL || 'meta-llama/llama-3.1-8b-instruct' };
  if (!cfg) return null;
  const fn = async ({ system, user, json = false, maxTokens = 150, timeoutMs = 4000 }) => {
    const signal = AbortSignal.timeout(timeoutMs);
    if (cfg.kind === 'gemini') {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${cfg.model}:generateContent`, {
        method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': cfg.key },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { maxOutputTokens: maxTokens, temperature: 0.4, ...(json ? { responseMimeType: 'application/json' } : {}) } }),
      });
      if (!r.ok) throw new Error(`gemini ${r.status}`);
      return (await r.json()).candidates?.[0]?.content?.parts?.[0]?.text ?? null;
    }
    const r = await fetch(cfg.url, {
      method: 'POST', signal, headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify({ model: cfg.model, max_tokens: maxTokens, temperature: 0.4, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], ...(json ? { response_format: { type: 'json_object' } } : {}) }),
    });
    if (!r.ok) throw new Error(`llm ${r.status}`);
    return (await r.json()).choices?.[0]?.message?.content ?? null;
  };
  fn.provider = cfg.kind === 'gemini' ? 'gemini' : cfg.url.includes('groq') ? 'groq' : 'openrouter';
  return fn;
}
