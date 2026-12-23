// Nothing a stranger sends, and nothing that breaks behind the app, may stop the server or freeze the live score.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { once } from 'node:events';
import WebSocket from 'ws';
import { createApp } from '../src/app.js';
import { createBackup } from '../src/backup.js';
import { Hub } from '../src/hub.js';
import { googleVerifier, sendersFromEnv } from '../src/senders.js';

const PASS = 'Str0ng-Admin-Pass', ODD = { toString: 1 };
let ctx, base, port, token;
const app = (o = {}) => createApp({ dbPath: ':memory:', autosim: false, seed: 1, secret: 's', redisUrl: null, llm: null, voice: null, adminPassword: PASS, ...o });
const call = async (path, { method = 'GET', body, headers = {}, auth = true } = {}) => { const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(auth && token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }); const text = await r.text(); let b = null; try { b = JSON.parse(text); } catch {} return { status: r.status, body: b, headers: r.headers }; };
const raw = (text) => new Promise((ok) => { let d = ''; const s = net.connect(port, '127.0.0.1', () => s.write(text)); s.on('data', (x) => { d += x; }); s.on('error', () => ok('')); s.on('close', () => ok(d)); setTimeout(() => s.destroy(), 400); });
const alive = async (what) => assert.equal((await call('/api/health')).body?.status, 'ok', `the server is still up after ${what}`);
before(async () => { ctx = await app(); await ctx.listen(0); port = ctx.server.address().port; base = `http://127.0.0.1:${port}`; token = (await call('/api/auth/signup', { method: 'POST', body: { email: 'a@x.dev', password: 'password123', name: 'Asha' } })).body.token; });
after(async () => { await ctx.close(); });

test('odd values in a request are refused and never stop the server', async () => {
  const M = '/api/matches/demo';
  for (const [method, path, body] of [['POST', `${M}/ask`, { question: ODD }], ['POST', `${M}/chat`, { text: ODD }], ['POST', '/api/auth/otp/request', { channel: 'email', target: ODD }], ['POST', '/api/auth/otp/request', { channel: 'phone', target: ODD }], ['POST', '/api/auth/otp/verify', { channel: 'email', target: 'a@x.dev', code: ODD }],
    ['POST', '/api/auth/signup', { email: ODD, password: ODD, name: ODD }], ['POST', '/api/auth/signup', { email: 'p@x.dev', password: 'password123', name: 'P', phone: ODD }], ['PATCH', '/api/me', { name: ODD }], ['PATCH', '/api/me', { phone: ODD }], ['POST', '/api/popular', { kind: ODD, id: 'x' }], ['POST', `${M}/predictions`, { innings: ODD, over: ODD, bucket: ODD }]])
    assert.equal((await call(path, { method, body })).status, 400, `${method} ${path} ${JSON.stringify(body)}`);
  for (const [path, body] of [['/api/auth/login', { email: ODD, password: ODD }], ['/api/admin/login', { email: ODD, password: ODD }]]) assert.equal((await call(path, { method: 'POST', body })).status, 401, path);
  assert.equal((await call('/api/push/unsubscribe', { method: 'POST', body: { endpoint: ODD } })).status, 204);
  for (const p of ['/api/players?names[toString]=1', `${M}/events/1/venue?x[toString]=1`, `${M}/balls?since[toString]=1`]) assert.ok((await call(p)).status < 500, p);
  await alive('odd values');
});

test('a broken address on the live connection is refused and never stops the server', async () => {
  const up = (path) => raw(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`);
  for (const p of ['//', 'http://[', '/nope', '/%', `/ws?matchId=demo&since=${'9'.repeat(400)}`]) { await up(p); await alive(p); }
});

test('requests the server cannot read get a 4xx answer, not a server error', async () => {
  assert.match(await raw('GET /api/matches/%E0%A4%A HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n'), /^HTTP\/1\.1 400/);
  assert.equal((await call('/api/auth/login', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json; charset=evil' } })).status, 415);
  assert.equal((await call('/api/auth/login', { method: 'POST', body: '{}', headers: { 'content-encoding': 'evil' } })).status, 415);
});

test('when something breaks inside a waiting request, that request fails and the server goes on', async () => {
  const was = ctx.store.addChat, log = console.error; ctx.store.addChat = () => { throw new Error('disk full'); }; console.error = () => {};
  try { const r = await call('/api/matches/demo/chat', { method: 'POST', body: { text: 'hello' } }); assert.equal(r.status, 500); assert.equal(r.body.error.code, 'internal'); assert.doesNotMatch(JSON.stringify(r.body), /disk/); } finally { ctx.store.addChat = was; console.error = log; }
  const due = ctx.store.pushDue; ctx.store.pushDue = () => { throw new Error('disk full'); }; try { for (let i = 0; i < 40; i++) ctx.sim.bowl(); } finally { ctx.store.pushDue = due; }
  await alive('a failing disk');
});

test('many people signing in at once do not freeze the live score', async () => {
  const c = await app(); await c.listen(0); const B = `http://127.0.0.1:${c.server.address().port}`;
  try {
    const post = (p, body) => fetch(B + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.status);
    let last = performance.now(), worst = 0; const t = setInterval(() => { const n = performance.now(); worst = Math.max(worst, n - last); last = n; }, 5);
    const got = await Promise.all(Array.from({ length: 18 }, (_, i) => post('/api/auth/signup', { email: `s${i}@x.dev`, password: 'password123', name: 'S' }))); clearInterval(t);
    assert.ok(got.every((s) => s === 201), got.join()); assert.ok(worst < 250, `stood still for ${Math.round(worst)} ms`);
    const same = await Promise.all([1, 2].map(() => post('/api/auth/signup', { email: 'twin@x.dev', password: 'password123', name: 'T' }))); assert.deepEqual(same.sort(), [201, 409]);
  } finally { await c.close(); }
});

test('wrong passwords sent all at once are still counted, and a stranger cannot lock the owner out', async () => {
  const c = await app({ trustProxy: 1 }); await c.listen(0); const B = `http://127.0.0.1:${c.server.address().port}`;
  const go = (path, body, ip) => fetch(B + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify(body) }).then((r) => r.status);
  try {
    await go('/api/auth/signup', { email: 'own@x.dev', password: 'password123', name: 'O' }, '9.9.9.9');
    const got = await Promise.all(Array.from({ length: 14 }, (_, i) => go('/api/auth/login', { email: 'own@x.dev', password: `wrong-pass-${i}` }, '1.1.1.1'))); assert.equal(got.filter((s) => s === 401).length, 8); assert.equal(got.filter((s) => s === 429).length, 6);
    assert.equal(await go('/api/auth/login', { email: 'own@x.dev', password: 'password123' }, '9.9.9.9'), 200, 'the owner still gets in from their own address');
    const adm = await Promise.all(Array.from({ length: 9 }, (_, i) => go('/api/admin/login', { email: 'admin@krikbuzz.live', password: `wrong-pass-${i}` }, `2001:db8:1:2::${i + 1}`))); assert.equal(adm.filter((s) => s === 401).length, 5, 'one home network counts as one address');
  } finally { await c.close(); }
});

test('a viewer who reads slowly does not fill the memory, and there is a limit to open connections', async () => {
  const balls = Array.from({ length: 4000 }, (_, i) => ({ type: 'ball', seq: i + 1, pad: 'x'.repeat(1000) })), store = { match: () => ({ id: 'demo' }), lastSeq: () => 4000, ballsSince: (_id, s, n = 1e9) => balls.slice(s, s + n) };
  const hub = new Hub({ store, pollMs: 1e6, maxClients: 3, maxPerAddress: 2 }), sent = []; let held = 5 << 20;
  const ws = { readyState: 1, get bufferedAmount() { return held; }, send: (d) => sent.push(d), on: () => {}, terminate() { this.readyState = 3; }, close(code) { this.readyState = 3; this.code = code; } };
  hub.onConnection(ws, { url: '/ws?matchId=demo&since=0', socket: { remoteAddress: 'a' } }); await new Promise((r) => setTimeout(r, 120)); assert.ok(sent.length < 1100, `${sent.length} messages waiting for a viewer who is not reading`);
  held = 0; await new Promise((r) => setTimeout(r, 400)); assert.equal(sent.length, 4001); assert.deepEqual(sent.slice(1).map((x) => JSON.parse(x).seq), balls.map((b) => b.seq));
  const more = (address) => { const s = { ...ws, readyState: 1, bufferedAmount: 0, send: () => {}, close(code) { this.code = code; } }; hub.onConnection(s, { url: '/ws?matchId=demo', socket: { remoteAddress: address } }); return s.code; };
  assert.equal(more('a'), undefined); assert.equal(more('a'), 1013); assert.equal(more('b'), undefined); assert.equal(more('c'), 1013); await hub.close();
});

test('the whole history can be read, but not again and again', async () => {
  while (ctx.store.lastSeq('demo') < 5200) ctx.sim.bowl();
  const codes = []; for (let i = 0; i < 12; i++) codes.push((await call('/api/matches/demo/balls?since=0')).status); assert.equal(codes[0], 200); assert.equal(codes.at(-1), 429);
  const near = await call(`/api/matches/demo/balls?since=${ctx.store.lastSeq('demo') - 100}`); assert.equal(near.status, 200); assert.equal(near.body.balls.length, 100);
});

test('figures kept in memory always match the database', async () => {
  const cur = () => ctx.store.getState('demo').innings, sum = (l) => l.reduce((n, x) => n + x.runs, 0), name = ctx.store.battingRows('demo')[0].name;
  const check = async () => { const p = (await call(`/api/players/${encodeURIComponent(name)}`)).body, all = ctx.store.battingRows('demo').filter((x) => x.name === name); assert.equal(p.batting.runs, sum(all)); assert.equal((await call('/api/matches/demo/results')).body.results[0].matchNo, Math.floor((cur() - 1) / 2)); };
  await check(); const was = cur(); while (cur() < was + 5) ctx.sim.bowl(); await new Promise((r) => setTimeout(r, 2100)); await check();
});

test('a new name or phone number is saved to the backup soon, like everything else a fan does', async () => {
  const was = ctx.store.peopleMark(); await call('/api/me', { method: 'PATCH', body: { name: 'Asha Rao' } }); assert.notEqual(ctx.store.peopleMark(), was);
});

test('a backup service that never answers cannot stop the app from starting or stopping', async () => {
  const never = () => new Promise(() => {}), b = createBackup({ client: { get: never, set: never }, key: 'k', waitMs: 50, log: () => {} });
  assert.equal(await b.restore('no-such-file.db'), 'unavailable');
  const c = createBackup({ client: { get: async () => null, set: never }, key: 'k', waitMs: 50, log: () => {} }); await c.restore('no-such-file.db'); assert.equal(await c.save(ctx.store), false);
});

test('email, SMS and Google are given a limited time to answer', async () => {
  const seen = [], f = async (_u, o) => { seen.push(o?.signal instanceof AbortSignal); return { ok: false, status: 500 }; };
  const s = sendersFromEnv({ RESEND_API_KEY: 'k', MAIL_FROM: 'm', TWILIO_ACCOUNT_SID: 'a', TWILIO_AUTH_TOKEN: 'b', TWILIO_FROM: 'c' }, f); await assert.rejects(s.email({ to: 'x', code: '1' })); await assert.rejects(s.sms({ to: 'x', code: '1' })); await assert.rejects(googleVerifier('id', f)('t')); assert.deepEqual(seen, [true, true, true]);
});

test('one address cannot flood a public server, and one fan cannot book out the ground', async () => {
  const c = await app({ apiLimit: 30 }); await c.listen(0); const B = `http://127.0.0.1:${c.server.address().port}`;
  try { const got = await Promise.all(Array.from({ length: 45 }, () => fetch(`${B}/api/push/latest`).then((r) => r.status))); assert.equal(got.filter((s) => s === 200).length, 30); assert.equal(got.filter((s) => s === 429).length, 15); assert.equal((await fetch(`${B}/api/health`)).status, 200, 'the host can always ask if it is up'); } finally { await c.close(); }
  const no = Math.ceil(ctx.store.getState('demo').innings / 2) + 3, codes = []; for (let i = 0; i < 32; i++) codes.push((await call(`/api/matches/demo/events/${no}/tickets`, { method: 'POST', body: { stand: 'general', qty: 1 } })).status); assert.equal(codes[0], 201); assert.equal(codes.at(-1), 429);
});
