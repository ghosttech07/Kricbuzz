import test from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { Store } from '../src/store.js';
import { createPush } from '../src/push.js';
import { createApp } from '../src/app.js';

const EP = 'https://fcm.googleapis.com/fcm/send/abc', b64 = (b) => Buffer.from(b).toString('base64url'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = () => { const e = createECDH('prime256v1'); e.generateKeys(); const auth = randomBytes(16); return { keys: { p256dh: b64(e.getPublicKey()), auth: b64(auth) },
  /** What a browser does with an encrypted push (RFC 8291). */
  read(body) {
    const salt = body.subarray(0, 16), n = body[20], from = body.subarray(21, 21 + n), sealed = body.subarray(21 + n), H = (ikm, s, info, len) => Buffer.from(hkdfSync('sha256', ikm, s, info, len));
    const ikm = H(e.computeSecret(from), auth, Buffer.concat([Buffer.from('WebPush: info\0'), e.getPublicKey(), from]), 32), d = createDecipheriv('aes-128-gcm', H(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), H(ikm, salt, 'Content-Encoding: nonce\0', 12));
    d.setAuthTag(sealed.subarray(-16)); const plain = Buffer.concat([d.update(sealed.subarray(0, -16)), d.final()]); assert.equal(plain.at(-1), 2); return JSON.parse(plain.subarray(0, -1));
  } }; };
const rig = () => { const calls = []; return { calls, push: createPush({ store: new Store(), fetchImpl: async (url, init) => { calls.push({ url, init }); return { status: 201 }; } }) }; };
const wicket = { kind: 'wicket', title: 'Wicket! 12/1', body: 'A B is out', tag: 'w7', about: ['india', 'australia', 'A B'] };

test('an alert carries its own words, sealed so that only that browser can read them', async () => {
  const b = browser(), { push, calls } = rig(); push.subscribe(EP, { wk: true, keys: b.keys }); await push.notify(wicket);
  const { headers, body } = calls[0].init; assert.equal(headers['content-encoding'], 'aes128gcm'); assert.equal(headers.urgency, 'high'); assert.ok(!Buffer.from(body).includes('Wicket'));
  assert.deepEqual(b.read(Buffer.from(body)), { title: 'Wicket! 12/1', body: 'A B is out', tag: 'w7' });
});

test('"only what I follow" also holds when the app is closed', async () => {
  const { push, calls } = rig(), on = (n, only) => push.subscribe(`${EP}${n}`, { wk: true, only });
  on(1, null); on(2, ['india']); on(3, ['england']); on(4, ['A B']); on(5, []); await push.notify(wicket);
  assert.deepEqual(calls.map((c) => c.url.at(-1)).sort(), ['1', '2', '4', '5'], 'nobody followed means every match, as in the app');
});

test('a subscription with damaged keys or an odd list is refused, one without keys still works', async () => {
  const c = await createApp({ autosim: false, llm: null, redisUrl: null, voice: null }); await c.listen(0, '127.0.0.1'); const b = browser();
  const post = async (body) => (await fetch(`http://127.0.0.1:${c.server.address().port}/api/push/subscribe`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: EP, wk: true, ...body }) })).status;
  try {
    assert.equal(await post({}), 201); assert.equal(await post({ keys: b.keys, only: ['india', 'Om Rastogi'] }), 201);
    for (const bad of [{ keys: { p256dh: 'x', auth: 'y' } }, { keys: { ...b.keys, p256dh: b64(Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)])) } }, { keys: 'no' }, { only: 'india' }, { only: [5] }, { only: Array(200).fill('a') }, { only: ['x'.repeat(100)] }]) assert.equal(await post(bad), 400, JSON.stringify(bad));
  } finally { await c.close(); }
});

/* the service worker itself, run with a pretend network and cache */
function worker() {
  const on = {}, stores = new Map(), net = { answer: null }, shown = [];
  const key = (r) => (typeof r === 'string' ? r : r.url).replace('http://kb', ''), store = (n) => stores.get(n) ?? stores.set(n, new Map()).get(n);
  const caches = { open: async (n) => ({ put: async (r, v) => { store(n).set(key(r), v); }, addAll: async () => {} }), match: async (r) => { for (const s of stores.values()) if (s.has(key(r))) return s.get(key(r)).clone(); }, keys: async () => [...stores.keys()], delete: async (n) => stores.delete(n) };
  const self = { addEventListener: (k, f) => { on[k] = f; }, skipWaiting() {}, clients: { claim() {}, matchAll: async () => [] }, registration: { showNotification: async (t, o) => { shown.push([t, o.body]); } } };
  vm.runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, caches, location: { origin: 'http://kb' }, URL, setTimeout: (f, ms) => setTimeout(f, ms / 50), Promise, Date, fetch: async (r) => net.answer(key(r)) });
  const get = async (path) => { let out = null; const later = []; on.fetch({ request: { url: `http://kb${path}`, method: 'GET' }, respondWith: (p) => { out = p; }, waitUntil: (p) => later.push(p) }); const r = out && await out; await wait(5); return r; };
  return { get, net, caches, shown, push: async (data) => { let p; on.push({ data, waitUntil: (x) => { p = x; } }); await p; } };
}
test('a broken server or a very slow network does not spoil or hide the saved app', async () => {
  const w = worker(); w.net.answer = () => new Response('good'); await (await w.get('/app.js')).text();
  w.net.answer = () => new Response('Bad gateway', { status: 502 }); assert.equal(await (await w.get('/app.js')).text(), 'good'); assert.equal((await w.get('/new.js')).status, 502);
  w.net.answer = () => { throw new TypeError('offline'); }; assert.equal(await (await w.get('/app.js')).text(), 'good', 'the error page was not kept');
  w.net.answer = () => new Promise(() => {}); assert.equal(await (await w.get('/app.js')).text(), 'good', 'a network that never answers');
});
test('the real match, results and scorecard are answered with no connection; private pages are never kept', async () => {
  const w = worker(); w.net.answer = (p) => new Response(p); for (const p of ['/api/real-match', '/api/matches/demo/results', '/api/me/tickets', '/admin']) await w.get(p);
  await (await w.caches.open('kb-data-v2')).put('/api/matches/demo/balls?since=0', new Response('balls'));
  w.net.answer = () => { throw new TypeError('offline'); };
  assert.equal(await (await w.get('/api/real-match')).text(), '/api/real-match'); assert.equal((await w.get('/api/matches/demo/results')).status, 200); assert.equal(await (await w.get('/api/matches/demo/balls?since=0')).text(), 'balls');
  assert.equal(await w.get('/api/me/tickets'), null); assert.equal(await w.get('/admin'), null);
});
test('a closed app shows the words that came with the alert, without asking the server', async () => {
  const w = worker(); w.net.answer = () => { throw new TypeError('offline'); };
  await w.push({ json: () => ({ title: 'Wicket! 12/1', body: 'A B is out', tag: 'w7' }) }); assert.deepEqual(w.shown, [['Wicket! 12/1', 'A B is out']]);
});

test('spoken questions are understood as speech recognition writes them', async () => {
  const c = await createApp({ dbPath: ':memory:', seed: 8, autosim: false, llm: null, redisUrl: null, voice: null, tickMs: 5 });
  try {
    c.sim.start(); while (c.store.getState('demo').innings !== 2 || c.store.getState('demo').legal < 14) await wait(5); c.sim.stop();
    const say = async (q) => c.ai.ask('demo', q, () => false);
    for (const q of ['what happened in over two', 'what happened in over to', 'what happened in over too']) assert.match((await say(q)).answer, /^Over 2 of/, q);
    assert.match((await say('how many force have been hit')).answer, /^\d+ fours?/); assert.match((await say('how many wicked have fallen')).answer, /^\d+ wickets? /);
    const all = (await say('how many runs did australia score')).answer; assert.equal((await say('what did australia make')).answer, all);
    assert.equal((await say('what did virat kohli make')).grounded, false);
  } finally { await c.close(); }
});
