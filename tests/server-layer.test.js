// What was added around the app: caching, health checks, limits, the fan's cookie, two-factor sign-in, error tracking, flags and the load balancer.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { createApp } from '../src/app.js';
import { createCache } from '../src/cache.js';
import { codeAt, checkCode, base32 } from '../src/totp.js';
import { scrub } from '../src/errors.js';
import { createBalancer } from '../src/balancer.js';

const PW = 'demo-pass-1', BOSS = { email: 'boss@x.dev', password: 'boss-pass-123' };
let ctx, L, panel;
const call = async (path, { method, b, t, h = {}, at = L } = {}) => { const r = await fetch(at + path, { method: method ?? (b ? 'POST' : 'GET'), headers: { ...(b ? { 'content-type': 'application/json' } : {}), ...(t ? { authorization: `Bearer ${t}` } : {}), ...h }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, head: r.headers, body: await r.json().catch(() => null) }; };
const APP = { 'x-krikbuzz': '1' }, join_ = (n) => call('/api/auth/signup', { b: { email: `${n}@x.dev`, password: PW, name: n } }), cookieOf = (r) => r.head.get('set-cookie')?.split(';')[0];
const boss = (path, o = {}) => call(path, { ...o, h: { cookie: panel, 'x-admin-panel': '1' } });
before(async () => { ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 4, secret: 's', llm: null, adminEmail: BOSS.email, adminPassword: BOSS.password, twoFactor: true }); await ctx.listen(0, '127.0.0.1'); L = `http://127.0.0.1:${ctx.server.address().port}`; panel = cookieOf(await call('/api/admin/login', { b: BOSS })); });
after(() => ctx.close());

/* ---- caching ---- */
test('a repeated question is answered from the cache, and a new ball or an admin change makes it fresh at once', async () => {
  assert.equal((await call('/api/rankings')).head.get('x-cache'), 'miss'); const again = await call('/api/rankings'); assert.equal(again.head.get('x-cache'), 'hit'); assert.equal(again.body.men.odi.teams.length, 20);
  const s = '/api/series/ipl'; await call(s); assert.equal((await call(s)).head.get('x-cache'), 'hit'); ctx.sim.bowl(); assert.equal((await call(s)).head.get('x-cache'), 'miss');
  await boss('/api/admin/rankings/men/teams?format=odi', { method: 'PUT', b: { name: 'India', rating: 999 } }); const now = await call('/api/rankings'); assert.equal(now.body.men.odi.teams[0].rating, 999); assert.equal(now.body.edited, true);
});
test('nothing personal is ever cached', async () => {
  const a = (await join_('casha')).body;
  for (const p of ['/api/me', '/api/me/tickets', '/api/matches/demo/predictions/me', '/api/matches/demo/chat', '/api/matches/demo', '/api/matches/demo/balls?since=0']) assert.equal((await call(p, { t: a.token })).head.get('x-cache'), null, p);
  assert.ok(ctx.cache.keys().every((k) => !/\/me|chat|auth|admin/.test(k)));
});
test('the shared cache: used by a second server, dropped when Redis is slow or gone, and kept inside a daily budget', async () => {
  const m = new Map(); let calls = 0; const redis = { get: async (k) => { calls++; return m.get(k) ?? null; }, set: async (k, v) => { calls++; m.set(k, v); } };
  const a = createCache({ redis }), b = createCache({ redis }); a.put('k', '{"x":1}', 60, true); await new Promise((r) => setTimeout(r, 5)); assert.equal(await b.get('k', true), '{"x":1}');
  assert.equal(await createCache({ redis: { get: () => new Promise(() => {}), set: async () => {} }, waitMs: 20 }).get('k', true), null);
  assert.equal(await createCache({ redis: { get: async () => { throw new Error('down'); }, set: async () => { throw new Error('down'); } } }).get('k', true), null);
  calls = 0; const c = createCache({ redis, daily: 3 }); for (let i = 0; i < 10; i++) await c.get(`n${i}`, true); assert.equal(calls, 3);
  const d = createCache({ most: 5 }); for (let i = 0; i < 50; i++) d.put(`n${i}`, '1', 60); assert.equal(d.keys().length, 5);
});

/* ---- health ---- */
test('health: the simple check never changes, the deeper one says what works and gives nothing private away', async () => {
  assert.deepEqual((await call('/api/health')).body, { status: 'ok' });
  const r = await call('/api/health/ready'); assert.equal(r.status, 200); assert.equal(r.body.status, 'ok'); assert.deepEqual(Object.keys(r.body.checks).sort(), ['ai', 'backup', 'database', 'match', 'redis']);
  assert.ok(Object.values(r.body.checks).every((v) => ['ok', 'off', 'down'].includes(v))); assert.equal((await call('/api/admin/health')).status, 401);
  const full = (await boss('/api/admin/health')).body; assert.ok(full.memoryMb > 0 && full.databaseMs >= 0 && full.cache && 'pool' in full);
});
test('health: a broken database is reported as down with 503', async () => {
  const x = await createApp({ dbPath: ':memory:', autosim: false, secret: 's', llm: null }); await x.listen(0, '127.0.0.1'); const at = `http://127.0.0.1:${x.server.address().port}`;
  x.store.alive = () => { throw new Error('disk is gone at C:/secret'); }; const r = await call('/api/health/ready', { at }); assert.equal(r.status, 503); assert.equal(r.body.checks.database, 'down'); assert.doesNotMatch(JSON.stringify(r.body), /secret/); await x.close();
});

/* ---- limits ---- */
test('limits: every address has a share of reads and a smaller share of changes, and is told how much is left', async () => {
  const x = await createApp({ dbPath: ':memory:', autosim: false, secret: 's', llm: null, apiLimit: 30, writeLimit: 4 }); await x.listen(0, '127.0.0.1'); const at = `http://127.0.0.1:${x.server.address().port}`;
  const first = await call('/api/matches', { at }); assert.equal(first.head.get('ratelimit-limit'), '30'); assert.equal(first.head.get('ratelimit-remaining'), '29');
  const got = []; for (let i = 0; i < 6; i++) got.push((await call('/api/problems', { at, b: { text: 'x' } })).status); assert.deepEqual(got, [400, 400, 400, 400, 429, 429]);
  assert.equal((await call('/api/matches', { at })).status, 200); let last; for (let i = 0; i < 40; i++) last = await call('/api/matches', { at }); assert.equal(last.status, 429); assert.ok(Number(last.head.get('retry-after')) > 0); assert.equal((await call('/api/health', { at })).status, 200); await x.close();
});

/* ---- the fan's cookie ---- */
test('cookie: the app never sees the session, and a script or another site cannot use it', async () => {
  const r = await call('/api/auth/signup', { b: { email: 'cook@x.dev', password: PW, name: 'Cook' }, h: APP }); assert.equal(r.status, 201); assert.equal(r.body.token, undefined); const raw = r.head.get('set-cookie'); assert.match(raw, /^kb_fan=.+; Path=\/api; HttpOnly; SameSite=Strict; Max-Age=\d+$/);
  const cookie = cookieOf(r); assert.equal((await call('/api/me', { h: { cookie, ...APP } })).body.user.name, 'Cook'); assert.equal((await call('/api/me', { h: { cookie } })).status, 401, 'without the header only our own page can send');
  assert.match((await call('/api/auth/login', { b: { email: 'cook@x.dev', password: PW }, h: { ...APP, 'x-forwarded-proto': 'https' } })).head.get('set-cookie'), /; Secure$/);
  assert.doesNotMatch((await fetch(`${L}/api/me`, { method: 'OPTIONS' })).headers.get('access-control-allow-headers'), /krikbuzz/);
  const out = await call('/api/auth/logout', { method: 'POST', h: { cookie, ...APP } }); assert.match(out.head.get('set-cookie'), /Max-Age=0/); assert.equal((await call('/api/admin/overview', { h: { cookie, ...APP, 'x-admin-panel': '1' } })).status, 401);
});
test('cookie: the Bearer token of the brief works as before, and an old signed-in page moves over once', async () => {
  const a = (await join_('bearer')).body; assert.ok(a.token); const m = await call('/api/auth/cookie', { method: 'POST', t: a.token, h: APP }); assert.equal(m.status, 200); assert.equal((await call('/api/me', { h: { cookie: cookieOf(m), ...APP } })).body.user.id, a.user.id);
  assert.equal((await call('/api/auth/cookie', { method: 'POST', h: APP })).status, 401);
});

/* ---- two-factor ---- */
test('codes are the standard ones every authenticator app makes (RFC 6238)', () => {
  const key = Buffer.from('12345678901234567890'); for (const [t, c] of [[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [20000000000, '353130']]) assert.equal(codeAt(key, Math.floor(t / 30)), c);
  assert.equal(base32(key), 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'); assert.equal(checkCode(key, '287082', 0, 59_000), 1); assert.equal(checkCode(key, '287082', 1, 59_000), null, 'a code works once'); assert.equal(checkCode(key, '287082', 0, 200_000), null);
});
const turnOn = async (o, base = '/api/me') => { const s = await call(`${base}/2fa/start`, { b: { password: o.pw ?? PW }, ...o }); assert.equal(s.status, 200, JSON.stringify(s.body)); const key = Buffer.from([...s.body.secret].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('').match(/.{8}/g).map((x) => parseInt(x, 2))); const e = await call(`${base}/2fa/enable`, { b: { code: codeAt(key, Math.floor(Date.now() / 30000) - 1) }, ...o }); return { s, e, key }; };
test('two-factor: off unless chosen; once on, the password alone opens nothing', async () => {
  const a = (await join_('two')).body, creds = { email: 'two@x.dev', password: PW }; assert.ok((await call('/api/auth/login', { b: creds })).body.token);
  assert.equal((await call('/api/me/2fa/start', { t: a.token, b: { password: 'wrong-pass' } })).status, 403);
  const { s, e, key } = await turnOn({ t: a.token }); assert.match(s.body.uri, /^otpauth:\/\/totp\//); assert.doesNotMatch(s.body.uri, /two@x|%40/); assert.match(s.body.qr, /^M/); assert.equal(e.status, 200); assert.equal(e.body.codes.length, 10);
  assert.equal((await call('/api/me', { t: a.token })).status, 401, 'older sessions end');
  const step = (await call('/api/auth/login', { b: creds })).body; assert.equal(step.twoFactor, true); assert.equal(step.token, undefined); assert.equal(step.user, undefined); assert.equal((await call('/api/me', { t: step.ticket })).status, 401, 'the ticket is not a session');
  assert.equal((await call('/api/auth/2fa', { b: { ticket: step.ticket, code: '000000' } })).status, 401);
  const inn = await call('/api/auth/2fa', { b: { ticket: step.ticket, code: codeAt(key, Math.floor(Date.now() / 30000)) } }); assert.ok(inn.body.token); assert.equal(inn.body.user.twoFactor, true);
  const spare = e.body.codes[0], s2 = (await call('/api/auth/login', { b: creds })).body.ticket; assert.equal((await call('/api/auth/2fa', { b: { ticket: s2, code: spare } })).status, 200); assert.equal((await call('/api/auth/2fa', { b: { ticket: s2, code: spare } })).status, 401, 'a spare code works once');
  const raw = JSON.stringify(ctx.store.db.prepare('SELECT * FROM users').all()); assert.ok(!raw.includes(s.body.secret) && !raw.includes(spare));
  assert.equal((await call('/api/me/2fa/disable', { t: inn.body.token, b: { password: PW, code: '000000' } })).status, 401);
  assert.equal((await call('/api/me/2fa/disable', { t: inn.body.token, b: { password: PW, code: e.body.codes[1] } })).status, 200); assert.ok((await call('/api/auth/login', { b: creds })).body.token);
});
test('two-factor: guessing stops after five tries, and a made-up ticket is refused', async () => {
  const a = (await join_('guess')).body, { e } = await turnOn({ t: a.token }), t = (await call('/api/auth/login', { b: { email: 'guess@x.dev', password: PW } })).body.ticket, got = [];
  for (let i = 0; i < 6; i++) got.push((await call('/api/auth/2fa', { b: { ticket: t, code: `00000${i}` } })).status); assert.deepEqual(got, [401, 401, 401, 401, 401, 429]); assert.equal((await call('/api/auth/2fa', { b: { ticket: t, code: e.body.codes[0] } })).status, 429);
  assert.equal((await call('/api/auth/2fa', { b: { ticket: a.token, code: e.body.codes[0] } })).status, 401); assert.equal((await call('/api/auth/2fa', { b: { ticket: 'x.y', code: '123456' } })).status, 401);
});
test('two-factor for the admin panel, and a new ADMIN_PASSWORD is the way back in', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kb-2fa-')), dbPath = join(dir, 'a.db'), o = { dbPath, twoFactor: true, autosim: false, secret: 's', llm: null, adminEmail: BOSS.email };
  let x = await createApp({ ...o, adminPassword: BOSS.password }); await x.listen(0, '127.0.0.1'); let at = `http://127.0.0.1:${x.server.address().port}`;
  const c = cookieOf(await call('/api/admin/login', { at, b: BOSS })), { e, key } = await turnOn({ at, pw: BOSS.password, h: { cookie: c, 'x-admin-panel': '1' } }, '/api/admin'); assert.equal(e.status, 200);
  const no = await call('/api/admin/login', { at, b: BOSS }); assert.equal(no.status, 401); assert.equal(no.body.error.code, 'code_needed'); assert.equal(no.head.get('set-cookie'), null);
  assert.equal((await call('/api/admin/login', { at, b: { ...BOSS, code: '000000' } })).status, 401); assert.equal((await call('/api/admin/login', { at, b: { ...BOSS, code: codeAt(key, Math.floor(Date.now() / 30000)) } })).status, 200);
  await x.close(); x = await createApp({ ...o, adminPassword: 'another-boss-pass' }); await x.listen(0, '127.0.0.1'); at = `http://127.0.0.1:${x.server.address().port}`; assert.equal((await call('/api/admin/login', { at, b: { ...BOSS, password: 'another-boss-pass' } })).status, 200); await x.close(); rmSync(dir, { recursive: true, force: true });
});

/* ---- errors ---- */
test('errors: grouped, cleaned of anything personal, read by the admin only', async () => {
  assert.equal(scrub('mail asha@x.dev or +91 98765 43210, token eyJhbGciOiJIUzI1NiJ9abcdef.abc123def456ghi, /x?email=a'), 'mail [email] or [number], token [secret], /x');
  for (let i = 0; i < 3; i++) assert.equal((await call('/api/errors', { b: { message: 'x is not a function for asha@x.dev', stack: 'at draw (https://a/app.js:10:5)', page: '#/match/ask' } })).status, 204);
  assert.equal((await call('/api/errors', { b: { message: '' } })).status, 400); assert.equal((await call('/api/admin/errors')).status, 401);
  const { errors } = (await boss('/api/admin/errors')).body, e = errors.find((x) => /not a function/.test(x.message)); assert.equal(e.count, 3); assert.equal(e.where, 'app'); assert.equal(e.page, '#/match/ask'); assert.doesNotMatch(JSON.stringify(errors), /asha/); assert.doesNotMatch(ctx.store.getMeta('errors'), /function/);
  assert.equal((await boss(`/api/admin/errors/${e.id}`, { method: 'DELETE' })).status, 200); assert.equal((await boss('/api/admin/errors')).body.errors.length, errors.length - 1);
  let last; for (let i = 0; i < 40; i++) last = (await call('/api/errors', { b: { message: `m${i}` } })).status; assert.equal(last, 429);
});
test('errors: a failing request is recorded too, and the visitor is told nothing about it', async () => {
  const real = ctx.store.recentChat, quiet = console.error; console.error = () => {}; ctx.store.recentChat = () => { throw new Error('boom inside'); };
  try { const r = await call('/api/matches/demo/chat'); assert.equal(r.status, 500); assert.doesNotMatch(JSON.stringify(r.body), /boom/); } finally { ctx.store.recentChat = real; console.error = quiet; }
  assert.ok((await boss('/api/admin/errors')).body.errors.some((e) => e.where === 'server' && /boom inside/.test(e.message)));
});

/* ---- flags ---- */
test('flags: off, for some fans, for everyone; chosen fans see a feature first', async () => {
  const set = (k, b) => boss(`/api/admin/sections/${k}`, { method: 'PUT', b }), open = async () => (await call('/api/matches/demo')).body.content;
  assert.equal((await set('ask', { on: true, percent: 20 })).status, 200); assert.deepEqual((await open()).part, { ask: 20 }); assert.ok(!(await open()).hidden.includes('ask'));
  for (const percent of [0, 101, 5.5, '20']) assert.equal((await set('ask', { on: true, percent })).status, 400);
  await set('ask', { on: true }); assert.deepEqual((await open()).part, {});
  const a = (await join_('early')).body; assert.equal((await call('/api/me', { t: a.token })).body.early, false); assert.equal((await boss(`/api/admin/members/${a.user.id}/early`, { method: 'PUT', b: { on: true } })).status, 200); assert.equal((await call('/api/me', { t: a.token })).body.early, true);
  assert.doesNotMatch(JSON.stringify(await open()), /testers|early/);
  await set('twofa', { on: false }); assert.equal((await call('/api/me/2fa/start', { t: a.token, b: { password: PW } })).status, 403); await set('twofa', { on: true });
});

/* ---- load balancer ---- */
test('load balancer: spreads fans, keeps each on one copy, goes round a copy that stops and takes it back', async () => {
  const copy = (name) => new Promise((r) => { const s = http.createServer((q, w) => { w.setHeader('x-from', q.headers['x-forwarded-for'] ?? ''); if (q.url === '/api/health') return w.end('{"status":"ok"}'); let n = 0; q.on('data', (d) => { n += d.length; }).on('end', () => w.end(`${name}:${n}`)); }); s.on('upgrade', (q, sock) => { sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: x\r\nConnection: Upgrade\r\n\r\n'); sock.end(name); }); s.listen(0, '127.0.0.1', () => r(s)); });
  const a = await copy('A'), b = await copy('B'), pb = b.address().port, bal = createBalancer([a.address().port, pb], { everyMs: 40, trusted: 1 }); await bal.listen(0, '127.0.0.1'); const at = `http://127.0.0.1:${bal.port()}`;
  const ask = async (ip, o = {}) => { const r = await fetch(`${at}/x`, { headers: { 'x-forwarded-for': ip }, ...o }); return [await r.text(), r.status, r.headers.get('x-from')]; };
  try {
    const seen = {}; for (let i = 0; i < 60; i++) { const [t] = await ask(`10.0.0.${i}`); seen[t[0]] = (seen[t[0]] ?? 0) + 1; assert.equal((await ask(`10.0.0.${i}`))[0], t); } assert.ok(seen.A > 12 && seen.B > 12, JSON.stringify(seen));
    assert.match((await ask('9.9.9.9'))[2], /^9\.9\.9\.9, (::ffff:)?127\.0\.0\.1$/); assert.match((await ask('10.0.0.1', { method: 'POST', body: 'x'.repeat(50000) }))[0], /:50000$/);
    b.closeAllConnections(); await new Promise((r) => b.close(r)); for (let i = 0; i < 20; i++) assert.deepEqual((await ask(`10.0.0.${i}`)).slice(0, 2), ['A:0', 200]); assert.equal(bal.status().filter((x) => x.up).length, 1);
    await new Promise((r) => b.listen(pb, '127.0.0.1', r)); await new Promise((r) => setTimeout(r, 200)); assert.equal(bal.status().filter((x) => x.up).length, 2);
    a.closeAllConnections(); b.closeAllConnections(); a.close(); b.close(); await new Promise((r) => setTimeout(r, 150)); assert.equal((await ask('1.1.1.1'))[1], 503);
  } finally { await bal.close(); }
});
test('load balancer: the live match and its missed balls come through it', async () => {
  const bal = createBalancer([ctx.server.address().port], { everyMs: 50 }); await bal.listen(0, '127.0.0.1');
  const since = ctx.store.lastSeq('demo'); ctx.sim.bowl(); ctx.sim.bowl(); const ws = new WebSocket(`ws://127.0.0.1:${bal.port()}/ws?matchId=demo&since=${since}`), got = []; ws.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'ball') got.push(m.seq); });
  await new Promise((r) => ws.on('open', r)); ctx.sim.bowl(); for (let i = 0; i < 100 && got.length < 3; i++) await new Promise((r) => setTimeout(r, 10)); assert.deepEqual(got, [since + 1, since + 2, since + 3]); ws.terminate(); await bal.close();
});

/* ---- CDN and the split start ---- */
test('CDN: pictures and fonts are named there, scripts and styles never, and our own server stays the fallback', async () => {
  const cdn = 'https://cdn.jsdelivr.net/gh/a/b@c0ffee/public', x = await createApp({ dbPath: ':memory:', autosim: false, secret: 's', llm: null, cdn }); await x.listen(0, '127.0.0.1'); const at = `http://127.0.0.1:${x.server.address().port}`;
  const r = await fetch(`${at}/`), html = await r.text(), csp = r.headers.get('content-security-policy'); assert.ok(html.includes(`src="${cdn}/logo.webp"`) && html.includes(`<meta name="cdn" content="${cdn}">`)); assert.doesNotMatch(html, /<script[^>]+cdn\.|stylesheet" href="https/);
  assert.match(csp, /img-src 'self' data: https:\/\/cdn\.jsdelivr\.net\/gh\/a\/b@c0ffee\/public\//); assert.doesNotMatch(/script-src[^;]*/.exec(csp)[0] + /style-src[^;]*/.exec(csp)[0], /jsdelivr/);
  const css = await (await fetch(`${at}/fonts.css`)).text(); assert.match(css, /src:url\(https:\/\/cdn[^)]+latin\.woff2\) format\("woff2"\),url\(\/fonts\/[\w-]+\.woff2\)/); await x.close();
  const own = await fetch(`${L}/`); assert.doesNotMatch(await own.text() + own.headers.get('content-security-policy'), /jsdelivr/);
});
test('code splitting: the first page gets less than half of the code, and every later file is saved for offline use', async () => {
  const { readFileSync, readdirSync } = await import('node:fs'), size = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url)).length, pages = readdirSync(new URL('../public/pages', import.meta.url)).map((f) => `pages/${f}`), first = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8'), sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert.ok(size('app.js') < 0.4 * (size('app.js') + pages.reduce((n, f) => n + size(f), 0))); assert.doesNotMatch(first, /^import .*\/pages\//m, 'the start waits for none of them'); for (const f of pages) { assert.ok(sw.includes(`'/${f}'`), f); assert.equal((await fetch(`${L}/${f}`)).status, 200); }
});

test('two-factor is on hold: shown as coming soon, and neither a fan nor the admin can set it up', async () => {
  const x = await createApp({ dbPath: ':memory:', autosim: false, secret: 's', llm: null, adminEmail: BOSS.email, adminPassword: BOSS.password }); await x.listen(0, '127.0.0.1'); const at = `http://127.0.0.1:${x.server.address().port}`;
  const a = (await call('/api/auth/signup', { at, b: { email: 'soon@x.dev', password: PW, name: 'Soon' } })).body, h = { cookie: cookieOf(await call('/api/admin/login', { at, b: BOSS })), 'x-admin-panel': '1' };
  assert.equal((await call('/api/me', { at, t: a.token })).body.twoFactorOpen, false); assert.equal((await call('/api/admin/overview', { at, h })).body.twoFactorOpen, false);
  for (const [path, o] of [['/api/me/2fa/start', { t: a.token }], ['/api/me/2fa/enable', { t: a.token }], ['/api/admin/2fa/start', { h }], ['/api/admin/2fa/enable', { h }]]) { const r = await call(path, { at, ...o, b: { password: PW, code: '123456' } }); assert.equal(r.status, 403, path); assert.equal(r.body.error.code, 'coming_soon', path); }
  assert.ok((await call('/api/auth/login', { at, b: { email: 'soon@x.dev', password: PW } })).body.token); await x.close();
});
