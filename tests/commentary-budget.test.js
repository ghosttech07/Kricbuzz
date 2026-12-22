import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createCommentaryGate } from '../src/ai.js';
import { createApp } from '../src/app.js';

const plain = { runs: 1, wicket: false }, four = { runs: 4, wicket: false }, wkt = { runs: 0, wicket: true };

test('no AI commentary when nobody is watching', () => {
  const gate = createCommentaryGate({ now: () => 100_000 });
  assert.equal(gate(wkt, 0), false);
});

test('wickets and boundaries come sooner than ordinary balls', () => {
  let t = 100_000;
  const gate = createCommentaryGate({ now: () => t, bigGapMs: 10_000, plainGapMs: 30_000 });
  assert.equal(gate(plain, 1), true);
  t += 5_000;  assert.equal(gate(wkt, 1), false, 'too soon even for a wicket');
  t += 5_000;  assert.equal(gate(plain, 1), false);
  assert.equal(gate(four, 1), true);
  t += 30_000; assert.equal(gate(plain, 1), true);
});

test('the app calls the model for a ball only while a client is connected', async () => {
  let calls = 0;
  const ctx = await createApp({ dbPath: ':memory:', autosim: false, secret: 's', redisUrl: null, llm: async () => { calls++; return 'x'; } });
  await ctx.listen(0);
  const base = `127.0.0.1:${ctx.server.address().port}`;
  const post = async (path, body, token) => (await fetch(`http://${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })).json();
  const { token } = await post('/api/auth/login', { email: 'admin@krikbuzz.live', password: process.env.ADMIN_PASSWORD ?? 'Admin@12345' });
  try {
    await post('/api/matches/demo/simulate', { balls: 1 }, token);
    assert.equal(calls, 0);
    const ws = new WebSocket(`ws://${base}/ws?matchId=demo`);
    await new Promise((r) => ws.on('message', r));
    await post('/api/matches/demo/simulate', { balls: 1 }, token);
    assert.equal(calls, 1);
    ws.terminate();
  } finally { await ctx.close(); }
});
