import { clientCode } from './client.js';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../src/app.js';
import { LANGS, recapFacts, templateRecap, recapOk, createRecaps } from '../src/recap.js';
import { makeVoice } from '../src/voice.js';

const src = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url), 'utf8'), app = clientCode;
const body = (n) => app.slice(app.indexOf(`function ${n}(`), app.indexOf('\n}\n', app.indexOf(`function ${n}(`)));
const FACTS = { winner: 'Karnataka', loser: 'Saurashtra', margin: { by: 'runs', n: 4 }, first: { name: 'Karnataka', runs: 45, wickets: 3 }, second: { name: 'Saurashtra', runs: 41, wickets: 6 }, topScorer: { name: 'Arjun Rao', runs: 22, balls: 11 }, bestBowler: { name: 'Dev Shah', wickets: 3, runs: 9 }, playerOfMatch: 'Dev Shah' };
let ctx, base, spoken = [], fail = false;
const get = (p, headers) => fetch(`${base}/api/matches/demo/events/${p}`, { headers });
before(async () => {
  ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 4, oversPerInnings: 1, secret: 's', llm: null, voice: async (text, code) => { if (fail) throw new Error('down'); spoken.push([code, text]); return Buffer.from('0123456789'); } });
  await ctx.listen(0); base = `http://127.0.0.1:${ctx.server.address().port}`;
  while (ctx.store.getState('demo').innings < 5) ctx.sim.bowl();
});
after(() => ctx.close());

test('the summary speaks English, Hindi, Telugu, Tamil and Kannada, and each names the winner, the margin and the scores', () => {
  assert.deepEqual(Object.keys(LANGS), ['en', 'hi', 'te', 'ta', 'kn']);
  for (const [k, l] of Object.entries(LANGS)) {
    for (const margin of [{ by: 'runs', n: 4 }, { by: 'wickets', n: 7 }]) {
      const t = templateRecap({ ...FACTS, margin }, k);
      for (const x of ['Karnataka', 'Saurashtra', String(margin.n), '45', '41', 'Arjun Rao', 'Dev Shah']) assert.ok(t.includes(x), `${k} ${x}`);
      if (l.script) assert.match(t, l.script); assert.doesNotMatch(t, /undefined|null|NaN/);
    }
    assert.doesNotMatch(templateRecap({ ...FACTS, winner: null, loser: null, margin: null }, k), /undefined|null/);
  }
});

test('an AI script is used only when every number and name in it comes from the match', () => {
  const good = 'Karnataka ने Saurashtra को 4 रन से हराया। Arjun Rao ने 11 गेंदों में 22 रन बनाए और Dev Shah ने 3 विकेट लेकर मैच पलट दिया।';
  assert.ok(recapOk(good, FACTS, 'hi'));
  assert.ok(!recapOk(good.replace('22', '99'), FACTS, 'hi')); assert.ok(!recapOk(good.replace('22', '९९'), FACTS, 'hi'), 'local digits count too');
  assert.ok(!recapOk(good.replace('Arjun Rao', 'Virat Kohli'), FACTS, 'hi')); assert.ok(!recapOk(good, FACTS, 'ta'), 'wrong language');
  assert.ok(!recapOk('Karnataka won.', FACTS, 'en'), 'too short'); assert.ok(!recapOk(good.repeat(20), FACTS, 'hi'), 'too long');
});

test('the AI writes a script once per match and language; if it fails the built-in one is used', async () => {
  let calls = 0; const meta = new Map(), store = { getMeta: (k) => meta.get(k) ?? null, setMeta: (k, v) => meta.set(k, v) };
  const script = 'Karnataka beat Saurashtra by 4 runs in a tight finish. Arjun Rao hit 22 from 11 balls, and Dev Shah took 3 wickets for 9 runs to seal it.';
  const r = createRecaps({ store, factsFor: () => FACTS, llm: async () => { calls++; return JSON.stringify({ script }); } });
  const [a, b] = await Promise.all([r.text('demo', 1, 'en'), r.text('demo', 1, 'en')]); await r.text('demo', 1, 'en');
  assert.equal(a.source, 'ai'); assert.equal(a.text, b.text); assert.equal(calls, 1);
  const down = createRecaps({ store: { getMeta: () => null, setMeta() { throw new Error('a fallback must not be kept for good'); } }, factsFor: () => FACTS, llm: async () => { throw new Error('429'); } });
  assert.equal((await down.text('demo', 1, 'te')).source, 'template');
});

test('a finished match gives a summary and a voice clip in the chosen language; the clip is made once and can be read in parts', async () => {
  const j = await (await get('1/summary?lang=hi')).json(); assert.equal(j.lang, 'hi'); assert.equal(j.voice, true); assert.match(j.text, LANGS.hi.script);
  const a = await get('1/summary/audio?lang=hi'); assert.equal(a.status, 200); assert.equal(a.headers.get('content-type'), 'audio/mpeg'); assert.equal(await a.text(), '0123456789');
  const part = await get('1/summary/audio?lang=hi', { range: 'bytes=2-4' }); assert.equal(part.status, 206); assert.equal(part.headers.get('content-range'), 'bytes 2-4/10'); assert.equal(await part.text(), '234');
  assert.equal((await get('1/summary/audio?lang=hi', { range: 'bytes=50-60' })).status, 416);
  assert.deepEqual(spoken, [['hi-IN', j.text]]);
});

test('no summary for a live match or an unknown language, and a voice failure is a clean 503', async () => {
  assert.equal((await get('3/summary')).status, 404); assert.equal((await get('1/summary?lang=fr')).status, 400); assert.equal((await get('1/summary/audio?lang=fr')).status, 400);
  fail = true; const r = await get('2/summary/audio?lang=ta'); fail = false; assert.equal(r.status, 503); assert.ok(!(await r.text()).includes('down'));
});

test('paid voice clips have a daily limit', async () => {
  let n = 0; const r = createRecaps({ store: { getMeta: () => null, setMeta() {} }, factsFor: () => FACTS, voice: async () => { n++; return Buffer.from('x'); }, perDay: 2 });
  await r.audio('demo', 1, 'en'); await r.audio('demo', 1, 'hi'); await r.audio('demo', 1, 'en');
  await assert.rejects(r.audio('demo', 1, 'te')); assert.equal(n, 2);
});

test('Sarvam is asked for an mp3 in the right language, the key stays in the header, and no key means no voice', async () => {
  assert.equal(makeVoice({}), null);
  let sent; const v = makeVoice({ SARVAM_API_KEY: 'sk-test' }, async (url, o) => { sent = { url, ...o }; return new Response(JSON.stringify({ audios: [Buffer.from('mp3').toString('base64')] })); });
  assert.equal(String(await v('வணக்கம்', 'ta-IN')), 'mp3');
  const b = JSON.parse(sent.body); assert.equal(sent.url, 'https://api.sarvam.ai/text-to-speech'); assert.equal(sent.headers['api-subscription-key'], 'sk-test');
  assert.equal(b.language_code, 'ta-IN'); assert.equal(b.output_audio_codec, 'mp3'); assert.ok(!sent.body.includes('sk-test'));
  await assert.rejects(makeVoice({ SARVAM_API_KEY: 'k' }, async () => new Response('{}', { status: 402 }))('x', 'en-IN'));
});

test('votes are kept as totals only', async () => {
  const vote = (b) => fetch(`${base}/api/matches/demo/events/1/summary/vote`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  assert.equal((await vote({ lang: 'hi', up: true })).status, 204); assert.equal((await vote({ lang: 'hi', up: 'x' })).status, 400);
  assert.equal(ctx.store.getMeta('recapvote:hi:up'), '1');
});

test('finished matches offer the AI match summary under the result, and above Player of the match inside', () => {
  assert.match(body('resultCard'), /recapRow\(/); assert.doesNotMatch(body('liveCard'), /recapRow/);
  const s = body('resultSummary'); assert.ok(s.indexOf('recapPlayer(') > 0 && s.indexOf('recapPlayer(') < s.indexOf("'Player of the match'"));
  assert.match(body('recapRow'), /AI match summary/); assert.match(body('recapRow'), /aria-expanded/); assert.doesNotMatch(body('recapPlayer'), /autoplay/);
});

test('the page script loads: no name is declared twice', async () => {
  const { execFileSync } = await import('node:child_process'), { fileURLToPath } = await import('node:url');
  execFileSync(process.execPath, ['--check', fileURLToPath(new URL('../public/app.js', import.meta.url))], { stdio: 'pipe' });
});

test('Sarvam writes the scripts first, and Gemini or Groq stand in when it cannot', async () => {
  const { makeWriter } = await import('../src/voice.js'); let sent;
  const w = makeWriter({ SARVAM_API_KEY: 'sk-test' }, async () => 'backup', async (url, o) => { sent = { url, ...o }; return new Response(JSON.stringify({ choices: [{ message: { content: 'hello' } }] })); });
  assert.equal(await w({ system: 's', user: 'u' }), 'hello'); assert.equal(sent.url, 'https://api.sarvam.ai/v2/chat/completions'); assert.equal(sent.headers['api-subscription-key'], 'sk-test'); assert.ok(JSON.parse(sent.body).max_tokens > 0);
  assert.equal(await makeWriter({ SARVAM_API_KEY: 'k' }, async () => 'backup', async () => new Response('{}', { status: 429 }))({ system: 's', user: 'u' }), 'backup');
  assert.equal(makeWriter({}, null), null);
});
