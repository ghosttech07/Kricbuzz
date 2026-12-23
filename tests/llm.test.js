import test from 'node:test';
import assert from 'node:assert/strict';
import { makeLlm } from '../src/llm.js';

const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const gem = (t) => ok({ candidates: [{ content: { parts: [{ text: t }] } }] });
const oai = (t) => ok({ choices: [{ message: { content: t } }] });
const bad = (s) => ({ ok: false, status: s, json: async () => ({}) });
const stub = (map) => { const calls = []; const f = async (url) => { const k = url.includes('googleapis') ? 'gemini' : url.includes('groq') ? 'groq' : 'other'; calls.push(k); const r = map[k]; if (r instanceof Error) throw r; return r; }; f.calls = calls; return f; };

test('no keys configured returns null', () => assert.equal(makeLlm({}), null));

test('gemini answers first when both keys are set', async () => {
  const f = stub({ gemini: gem('from gemini'), groq: oai('from groq') });
  const llm = makeLlm({ GEMINI_API_KEY: 'a', GROQ_API_KEY: 'b' }, f);
  assert.equal(await llm({ system: 's', user: 'u' }), 'from gemini');
  assert.deepEqual(f.calls, ['gemini']);
  assert.equal(llm.provider, 'gemini+groq');
});

test('falls back to groq when gemini errors, times out or is empty', async () => {
  for (const g of [bad(429), new Error('timeout'), gem(null)]) {
    const f = stub({ gemini: g, groq: oai('from groq') });
    const llm = makeLlm({ GEMINI_API_KEY: 'a', GROQ_API_KEY: 'b' }, f);
    assert.equal(await llm({ system: 's', user: 'u' }), 'from groq');
    assert.deepEqual(f.calls, ['gemini', 'groq']);
  }
});

test('throws when every provider fails so callers use their fallbacks', async () => {
  const llm = makeLlm({ GEMINI_API_KEY: 'a', GROQ_API_KEY: 'b' }, stub({ gemini: bad(500), groq: bad(500) }));
  await assert.rejects(() => llm({ system: 's', user: 'u' }));
});

test('a single key works alone', async () => {
  const llm = makeLlm({ GROQ_API_KEY: 'b' }, stub({ groq: oai('only groq') }));
  assert.equal(await llm({ system: 's', user: 'u' }), 'only groq');
  assert.equal(llm.provider, 'groq');
});

test('a provider that answers 429 is rested, then tried again after the cooldown', async () => {
  let t = 1000;
  const f = stub({ gemini: bad(429), groq: oai('from groq') });
  const llm = makeLlm({ GEMINI_API_KEY: 'a', GROQ_API_KEY: 'b' }, f, () => t);
  await llm({ system: 's', user: 'u' });
  await llm({ system: 's', user: 'u' });
  assert.deepEqual(f.calls, ['gemini', 'groq', 'groq']);
  t += 61_000;
  await llm({ system: 's', user: 'u' });
  assert.deepEqual(f.calls.slice(3), ['gemini', 'groq']);
});

test('when every provider is resting it fails at once without calling anyone', async () => {
  const f = stub({ gemini: bad(429), groq: bad(429) });
  const llm = makeLlm({ GEMINI_API_KEY: 'a', GROQ_API_KEY: 'b' }, f, () => 1000);
  await assert.rejects(() => llm({ system: 's', user: 'u' }));
  const n = f.calls.length;
  await assert.rejects(() => llm({ system: 's', user: 'u' }));
  assert.equal(f.calls.length, n);
});

test('gemini defaults to the lite model, whose free quota lasts through a match', async () => {
  const urls = [];
  const f = async (url) => { urls.push(url); return gem('hi'); };
  await makeLlm({ GEMINI_API_KEY: 'a' }, f)({ system: 's', user: 'u' });
  assert.match(urls[0], /models\/gemini-flash-lite-latest:generateContent/);
});

test('gemini is asked to think as little as possible, in the form its model version accepts', async () => {
  const bodies = [];
  const f = async (_url, init) => { bodies.push(JSON.parse(init.body)); return gem('hi'); };
  await makeLlm({ GEMINI_API_KEY: 'a' }, f)({ system: 's', user: 'u' });
  await makeLlm({ GEMINI_API_KEY: 'a', GEMINI_MODEL: 'gemini-2.5-flash' }, f)({ system: 's', user: 'u' });
  assert.deepEqual(bodies.map((b) => b.generationConfig.thinkingConfig), [{ thinkingLevel: 'minimal' }, { thinkingBudget: 0 }]);
});

test('a gemini answer split into several parts is kept whole', async () => {
  const f = stub({ gemini: ok({ candidates: [{ content: { parts: [{ text: 'It left' }, { text: ' the bat.' }] } }] }) });
  assert.equal(await makeLlm({ GEMINI_API_KEY: 'a' }, f)({ system: 's', user: 'u' }), 'It left the bat.');
});
