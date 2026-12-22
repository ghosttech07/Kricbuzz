import test from 'node:test';
import assert from 'node:assert/strict';
import { createPublicKey, verify } from 'node:crypto';
import { Store } from '../src/store.js';
import { createPush, allowedEndpoint } from '../src/push.js';
import { createApp } from '../src/app.js';

const EP = 'https://fcm.googleapis.com/fcm/send/abc';
const wicket = { kind: 'wicket', title: 'Wicket! 12/1', body: 'A B is out', tag: 'w7' };
const rig = (status = 201) => {
  let t = 1_000_000; const calls = [];
  const push = createPush({ store: new Store(), now: () => t, fetchImpl: async (url, init) => { calls.push({ url, init }); return { status }; } });
  return { push, calls, tick: (ms) => { t += ms; } };
};

test('only real browser push services are accepted, so the server cannot be aimed elsewhere', () => {
  for (const ok of [EP, 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-pn1p.notify.windows.com/w/?token=x']) assert.equal(allowedEndpoint(ok), true, ok);
  for (const no of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com.evil.test/x', 'https://evil.test/fcm.googleapis.com', 'https://fcm.googleapis.com:8443/x', 'https://a:b@fcm.googleapis.com/x', 'nonsense', '']) assert.equal(allowedEndpoint(no), false, no);
});

test('a wicket is sent with a signature the push service can verify', async () => {
  const { push, calls } = rig();
  push.subscribe(EP, { wk: true, start: false });
  await push.notify(wicket);
  assert.equal(calls.length, 1);
  const [, jwt, key] = calls[0].init.headers.authorization.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.equal(key, push.publicKey);
  const [h, p, sig] = jwt.split('.'), pt = Buffer.from(key, 'base64url');
  const pub = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: pt.subarray(1, 33).toString('base64url'), y: pt.subarray(33).toString('base64url') } });
  assert.equal(verify('sha256', Buffer.from(`${h}.${p}`), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')), true);
  assert.equal(JSON.parse(Buffer.from(p, 'base64url')).aud, 'https://fcm.googleapis.com');
  assert.deepEqual(push.latest(), wicket);
});

test('alerts are spaced out, follow the settings and stop for dead subscriptions', async () => {
  const a = rig();
  a.push.subscribe(EP, { wk: true, start: false });
  await a.push.notify(wicket); await a.push.notify(wicket);
  assert.equal(a.calls.length, 1, 'a second wicket straight after must not buzz again');
  a.tick(121_000); await a.push.notify(wicket);
  assert.equal(a.calls.length, 2);
  a.tick(121_000); await a.push.notify({ ...wicket, kind: 'start' });
  assert.equal(a.calls.length, 2, 'match start was not asked for');
  const gone = rig(410);
  gone.push.subscribe(EP, { wk: true });
  await gone.push.notify(wicket); gone.tick(121_000); await gone.push.notify(wicket);
  assert.equal(gone.calls.length, 1);
});

test('the push routes accept a browser subscription and refuse other addresses', async () => {
  const ctx = await createApp({ autosim: false, llm: null });
  await ctx.listen(0, '127.0.0.1');
  const base = `http://127.0.0.1:${ctx.server.address().port}/api/push`;
  const post = (path, body) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  try {
    assert.equal(Buffer.from((await (await fetch(`${base}/key`)).json()).key, 'base64url').length, 65);
    assert.equal((await post('/subscribe', { endpoint: EP, wk: true })).status, 201);
    assert.equal((await post('/subscribe', { endpoint: 'https://169.254.169.254/latest' })).status, 400);
    assert.equal((await post('/unsubscribe', { endpoint: EP })).status, 204);
    assert.equal((await (await fetch(`${base}/latest`)).json()).alert.kind, 'start', 'the toss at startup is the latest alert');
  } finally { await ctx.close(); }
});
