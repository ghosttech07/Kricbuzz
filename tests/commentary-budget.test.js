import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createCommentaryBatcher } from '../src/ai.js';
import { createApp } from '../src/app.js';

const ball = (seq) => ({ seq });

test('balls are handed over six at a time, so one model call covers an over and no ball is skipped', () => {
  const batch = createCommentaryBatcher();
  const out = Array.from({ length: 12 }, (_, i) => batch(ball(i + 1), 1)).filter(Boolean);
  assert.deepEqual(out.map((o) => o.map((x) => x.seq)), [[1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 12]]);
});

test('no AI commentary when nobody is watching', () => {
  const batch = createCommentaryBatcher();
  for (let i = 0; i < 20; i++) assert.equal(batch(ball(i), 0), null);
});

test('the app calls the model for an over only while a client is connected', async () => {
  let calls = 0;
  const ctx = await createApp({ dbPath: ':memory:', autosim: false, secret: 's', redisUrl: null, llm: async () => { calls++; return 'x'; } });
  await ctx.listen(0);
  const base = `127.0.0.1:${ctx.server.address().port}`;
  const post = async (path, body, token) => (await fetch(`http://${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })).json();
  const { token } = await post('/api/auth/login', { email: 'admin@krikbuzz.live', password: process.env.ADMIN_PASSWORD ?? 'Admin@12345' });
  try {
    await post('/api/matches/demo/simulate', { balls: 6 }, token);
    assert.equal(calls, 0);
    const ws = new WebSocket(`ws://${base}/ws?matchId=demo`);
    await new Promise((r) => ws.on('message', r));
    await post('/api/matches/demo/simulate', { balls: 6 }, token);
    assert.equal(calls, 1);
    ws.terminate();
  } finally { await ctx.close(); }
});
