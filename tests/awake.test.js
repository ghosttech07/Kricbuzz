import test from 'node:test';
import assert from 'node:assert/strict';
import { keepAwake } from '../src/awake.js';
const tick = () => new Promise((r) => setTimeout(r, 45));

test('on the host, the app visits its own public address so it is never idle for 15 minutes', async () => {
  const seen = [], stop = keepAwake({ env: { RENDER_EXTERNAL_URL: 'https://x.onrender.com' }, everyMs: 10, fetchImpl: async (u) => { seen.push(u); if (seen.length === 1) throw new Error('no answer'); return { body: { cancel: async () => {} } }; } });
  await tick(); stop(); const n = seen.length; assert.ok(n >= 2, 'one failed visit does not end it'); assert.equal(seen[0], 'https://x.onrender.com/api/health'); await tick(); assert.equal(seen.length, n);
});
test('it does nothing on a computer that is not the host, or when switched off', async () => {
  for (const env of [{}, { RENDER_EXTERNAL_URL: 'https://x.onrender.com', KEEP_AWAKE: 'off' }, { RENDER_EXTERNAL_URL: 'http://127.0.0.1' }]) { let n = 0; const stop = keepAwake({ env, everyMs: 5, fetchImpl: async () => { n++; } }); await tick(); stop(); assert.equal(n, 0); }
});
