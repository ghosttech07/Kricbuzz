import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import WebSocket from 'ws';
import { Hub } from '../src/hub.js';

// A tiny shared "database" standing in for the SQLite file two instances share.
const mkStore = () => { const balls = []; return { balls, match: (id) => (id === 'demo' ? { id } : null), lastSeq: () => balls.length, ballsSince: (_id, since, lim = 1e9) => balls.filter((b) => b.seq > since).slice(0, lim) }; };

test('a ball written by another instance reaches local clients even with no pub/sub', async () => {
  const store = mkStore();
  const hub = new Hub({ store, pollMs: 50 }); // no redisUrl: only the database poll can deliver
  const server = createServer(); hub.attach(server);
  await new Promise((r) => server.listen(0, r));
  const got = [];
  const ws = new WebSocket(`ws://localhost:${server.address().port}/ws?matchId=demo`);
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'ball') got.push(m.seq); });
  await new Promise((r) => ws.on('open', r));
  await new Promise((r) => setTimeout(r, 100));
  store.balls.push({ type: 'ball', seq: 1 }, { type: 'ball', seq: 2 }); // "other instance" inserts rows, publishes nothing here
  await new Promise((r) => setTimeout(r, 400));
  store.balls.push({ type: 'ball', seq: 3 });
  await new Promise((r) => setTimeout(r, 300));
  ws.close(); await hub.close(); server.close();
  assert.deepEqual(got, [1, 2, 3]);
});

test('an unreachable Redis does not stop the app from starting', async () => {
  const hub = new Hub({ store: mkStore(), redisUrl: 'redis://127.0.0.1:1', redisConnectMs: 500 });
  await import('redis'); // loading the library is not what is timed
  const t = Date.now();
  try { await hub.initRedis(); assert.ok(Date.now() - t < 3000); } // must resolve, running without pub/sub
  finally { await hub.close(); } // or it goes on trying to connect, and the run never ends
});
