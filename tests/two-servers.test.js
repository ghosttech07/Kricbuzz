// Two copies of the app on one database, as when the site runs on more than one server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import WebSocket from 'ws';
import { createApp } from '../src/app.js';

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function pair(run, extra = {}) {
  const dbPath = join(mkdtempSync(join(tmpdir(), 'kb-two-')), 'a.db'), o = { dbPath, autosim: false, seed: 4, secret: 's', redisUrl: null, llm: null, voice: null, ...extra };
  const a = await createApp(o), b = await createApp(o); await a.listen(0); await b.listen(0); const at = (c) => `http://127.0.0.1:${c.server.address().port}`;
  const post = async (c, p, body, tok) => { const r = await fetch(at(c) + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(tok ? { authorization: `Bearer ${tok}` } : {}) }, body: JSON.stringify(body) }); return { status: r.status, retry: r.headers.get('retry-after'), body: await r.json() }; };
  const join1 = async (c) => { const got = [], ws = new WebSocket(at(c).replace('http', 'ws') + '/ws?matchId=demo'); ws.on('message', (d) => got.push(JSON.parse(d))); await new Promise((r) => ws.on('open', r)); await pause(100); return { got, ws }; };
  try { await run({ a, b, post, join1, token: (await post(a, '/api/auth/signup', { email: 'f@x.dev', password: 'password123', name: 'Asha' })).body.token }); } finally { await a.close(); await b.close(); }
}

test('five messages in ten seconds is the limit for a fan, whichever server each message goes to', () => pair(async ({ a, b, post, token }) => {
  const all = []; for (let i = 0; i < 10; i++) all.push(await post(i % 2 ? b : a, '/api/matches/demo/chat', { text: `good shot ${i}` }, token));
  assert.deepEqual(all.map((r) => r.status), [201, 201, 201, 201, 201, 429, 429, 429, 429, 429]); assert.ok(Number(all[5].retry) >= 1 && Number(all[5].retry) <= 10);
}));

test('ten messages sent at the same moment to both servers: still five', () => pair(async ({ a, b, post, token }) => {
  const all = await Promise.all(Array.from({ length: 10 }, (_, i) => post(i % 2 ? b : a, '/api/matches/demo/chat', { text: `well played ${i}` }, token)));
  assert.equal(all.filter((r) => r.status === 201).length, 5); assert.equal(all.filter((r) => r.status === 429).length, 5);
}));

test('a blocked message counts towards the limit too', () => pair(async ({ a, b, post, token }) => {
  const all = []; for (let i = 0; i < 6; i++) all.push((await post(i % 2 ? b : a, '/api/matches/demo/chat', { text: 'you idiot' }, token)).status); assert.deepEqual(all, [422, 422, 422, 422, 422, 429]);
}));

test('without Redis, a message sent to one server still reaches the fans on the other, once', () => pair(async ({ a, b, post, join1, token }) => {
  const x = await join1(a), y = await join1(b); for (const t of ['hello', 'what a match']) await post(a, '/api/matches/demo/chat', { text: t }, token); await pause(700);
  for (const f of [x, y]) assert.deepEqual(f.got.filter((m) => m.type === 'chat').map((m) => m.text), ['hello', 'what a match']); x.ws.close(); y.ws.close();
}));

test('the AI writes the commentary while anyone watches, even if every fan is on the other server', () => {
  let asked = 0; const llm = async (q) => { if (/commentator/.test(q.system)) asked++; return '{}'; };
  return pair(async ({ a, b, join1 }) => {
    a.sim.bowl(); await pause(60); assert.equal(asked, 0, 'nobody is here yet'); const y = await join1(b); await pause(400); a.sim.bowl(); await pause(60); assert.equal(asked, 1); y.ws.close();
  }, { llm });
});
