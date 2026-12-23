// Text to speech with Sarvam (https://docs.sarvam.ai/api-reference/text-to-speech/convert). Without a key there is no server voice, and the page falls back to the device's own.
export function makeVoice(env = process.env, fetchImpl = globalThis.fetch) {
  const key = env.SARVAM_API_KEY?.trim();
  if (!key) return null;
  return async (text, languageCode) => {
    const r = await fetchImpl('https://api.sarvam.ai/text-to-speech', {
      method: 'POST', signal: AbortSignal.timeout(25_000), headers: { 'content-type': 'application/json', 'api-subscription-key': key },
      body: JSON.stringify({ text, language_code: languageCode, model: 'bulbul:v3', speaker: env.SARVAM_SPEAKER || 'shubh', output_audio_codec: 'mp3', speech_sample_rate: 24000, enable_preprocessing: true }),
    });
    if (!r.ok) throw Object.assign(new Error(`sarvam ${r.status}`), { status: r.status });
    const clip = (await r.json()).audios?.[0];
    if (!clip) throw new Error('sarvam returned no audio');
    return Buffer.from(clip, 'base64');
  };
}

/** Writes the summary scripts. Sarvam goes first: it is strong in Indian languages and does not use up the quota the live commentary needs. `backup` is the usual Gemini or Groq. */
export function makeWriter(env = process.env, backup = null, fetchImpl = globalThis.fetch) {
  const key = env.SARVAM_API_KEY?.trim();
  if (!key) return backup;
  return async (q) => {
    try {
      const r = await fetchImpl('https://api.sarvam.ai/v2/chat/completions', {
        method: 'POST', signal: AbortSignal.timeout(q.timeoutMs ?? 9000), headers: { 'content-type': 'application/json', 'api-subscription-key': key },
        body: JSON.stringify({ model: 'sarvam-105b-conversations', temperature: 0.4, max_tokens: q.maxTokens ?? 900, messages: [{ role: 'system', content: q.system }, { role: 'user', content: q.user }] }),
      });
      const text = r.ok ? (await r.json()).choices?.[0]?.message?.content : null;
      if (text) return text;
      throw new Error(`sarvam ${r.status}`);
    } catch (e) { if (backup) return backup(q); throw e; }
  };
}
