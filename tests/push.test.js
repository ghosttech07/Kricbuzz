import test from 'node:test';
import assert from 'node:assert/strict';
import { createPublicKey, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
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

test('a match start never holds back the wicket after it, and an alert waits ten minutes for a phone without a signal', async () => {
  const a = rig(); a.push.subscribe(EP, { wk: true, start: true });
  await a.push.notify({ ...wicket, kind: 'start' }); a.tick(5000); await a.push.notify(wicket); assert.equal(a.calls.length, 2);
  assert.equal(a.calls[1].init.headers.ttl, '600'); assert.equal(a.calls[1].init.headers.topic, 'kb-wicket'); assert.equal(a.push.status().sent, 2);
});

test('a push service that is down gets a second try', async () => {
  const seen = [], push = createPush({ store: new Store(), fetchImpl: async () => { seen.push(1); if (seen.length === 1) throw new Error('down'); return { status: 201 }; } });
  push.subscribe(EP, { wk: true }); await push.notify(wicket); assert.equal(seen.length, 2); assert.equal(push.status().sent, 1);
});

test('an ended subscription is reported, so the browser makes a new one', async () => {
  let status = 201; const ctx = await createApp({ autosim: false, llm: null, pushFetch: async () => ({ status }) }); await ctx.listen(0, '127.0.0.1');
  const post = async (path, body) => { const r = await fetch(`http://127.0.0.1:${ctx.server.address().port}/api/push${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return [r.status, (await r.json()).error?.code]; };
  try {
    assert.deepEqual(await post('/test', { endpoint: EP }), [404, 'not_found'], 'only a browser on the list gets a test');
    await post('/subscribe', { endpoint: EP, wk: true }); assert.equal((await post('/test', { endpoint: EP }))[0], 200);
    status = 410; assert.deepEqual(await post('/test', { endpoint: EP }), [410, 'ended']); assert.deepEqual(await post('/subscribe', { endpoint: EP, wk: true }), [410, 'ended']); assert.equal((await post('/subscribe', { endpoint: `${EP}2`, wk: true }))[0], 201);
    for (let i = 0; i < 4; i++) await post('/test', { endpoint: EP }); assert.equal((await post('/test', { endpoint: EP }))[0], 429);
  } finally { await ctx.close(); }
});

test('the phone sounds for an alert when the app is closed, stays quiet when it is on screen, and always shows it', async () => {
  const on = {}, shown = [], told = []; let pages = [];
  const self = { addEventListener: (k, f) => { on[k] = f; }, clients: { matchAll: async () => pages }, registration: { showNotification: async (t, o) => { shown.push(o.silent); } } };
  new Function('self', 'caches', 'fetch', 'location', readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'))(self, {}, null, { origin: 'http://kb' });
  const push = async (x) => { let p; on.push({ data: { json: () => x }, waitUntil: (y) => { p = y; } }); await p; };
  await push(wicket); await push({ ...wicket, quiet: true }); pages = [{ visibilityState: 'visible', postMessage: (m) => told.push(m.type) }]; await push(wicket); await push({ ...wicket, test: true });
  assert.deepEqual(shown, [false, true, true, false]); assert.deepEqual(told, ['test-alert']);
});
