import { clientCode } from './client.js';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import WebSocket from 'ws';
import { createApp } from '../src/app.js';
import { fixtureOf, seriesOf, seriesBySlug, registerSeasons, TEAMS } from '../src/game.js';
import { syncSeasons, addMatch, cutMatch } from '../src/seasons.js';
import { Store } from '../src/store.js';

const PASS = 'Str0ng-Admin-Pass', codes = [];
let ctx, base, fan, fanId, cookie;
const call = async (path, { method = 'GET', token, body, cookie: c, panel = true, headers = {} } = {}) => {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(panel ? { 'x-admin-panel': '1' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(c ? { cookie: c } : {}), ...headers }, body: body && JSON.stringify(body) });
  const text = await r.text(); let b = null; try { b = JSON.parse(text); } catch {} return { status: r.status, body: b, text, headers: r.headers };
};
const enter = (email = 'boss@x.dev', password = PASS) => call('/api/admin/login', { method: 'POST', body: { email, password } });
const jar = (r) => r.headers.get('set-cookie').split(';')[0];
before(async () => {
  ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 1, secret: 's', redisUrl: null, llm: null, voice: null, adminEmail: 'boss@x.dev', adminPassword: PASS, mailer: async (m) => { codes.push(m); }, googleClientId: 'g', googleVerify: async () => ({ email: 'boss@x.dev', emailVerified: true, name: 'Boss' }) });
  await ctx.listen(0); base = `http://127.0.0.1:${ctx.server.address().port}`;
  const s = (await call('/api/auth/signup', { method: 'POST', body: { email: 'private.person@x.dev', password: 'password123', name: 'Asha', phone: '9876543210' } })).body; fan = s.token; fanId = s.user.id;
  cookie = jar(await enter());
});
after(async () => { registerSeasons(null); await ctx.close(); });
const get = (p, o = {}) => call(p, { cookie, ...o });

test('/admin is its own page: a form, never cached, never listed by search engines', async () => {
  const r = await call('/admin'); assert.equal(r.status, 200); assert.match(r.text, /type="email"/); assert.match(r.text, /type="password"/);
  assert.match(r.headers.get('cache-control'), /no-store/); assert.match(r.headers.get('x-robots-tag'), /noindex/);
  assert.match(readFileSync('public/sw.js', 'utf8'), /\^\\\/admin/); assert.doesNotMatch(clientCode, /adminView|'Admin panel'/);
});

test('only the admin email with the admin password gets in; a fan and a wrong password get the same answer', async () => {
  const wrong = await enter('boss@x.dev', 'nope-nope-nope'), asFan = await enter('private.person@x.dev', 'password123'), none = await enter('ghost@x.dev', 'whatever123');
  for (const r of [wrong, asFan, none]) { assert.equal(r.status, 401); assert.equal(r.text, wrong.text); assert.equal(r.headers.get('set-cookie'), null); }
  const c = (await enter()).headers.get('set-cookie'); assert.match(c, /HttpOnly/); assert.match(c, /SameSite=Strict/); assert.match(c, /Path=\/api\/admin/);
  const https = await call('/api/admin/login', { method: 'POST', body: { email: 'boss@x.dev', password: PASS }, headers: { 'x-forwarded-proto': 'https' } }); assert.match(https.headers.get('set-cookie'), /Secure/);
});

test('nothing else opens the panel: no session, a fan, the app token of the admin, a forged or altered cookie, another site', async () => {
  const appToken = (await call('/api/auth/login', { method: 'POST', body: { email: 'boss@x.dev', password: PASS } })).body.token;
  const paths = [['/api/admin/overview', 'GET'], ['/api/admin/members', 'GET'], ['/api/admin/bowl', 'POST'], ['/api/admin/matches', 'POST'], ['/api/admin/matches/5', 'DELETE'], ['/api/admin/chat/1', 'DELETE'], [`/api/admin/members/${fanId}`, 'DELETE'], ['/api/admin/logout', 'POST']];
  for (const [p, method] of paths) for (const o of [{}, { token: fan }, { token: appToken }, { cookie: `kb_admin=${fan}` }, { cookie: `kb_admin=${appToken}` }, { cookie: cookie.slice(0, -2) + 'xx' }, { cookie, panel: false }])
    assert.equal((await call(p, { method, ...o })).status, 401, `${method} ${p} ${JSON.stringify(o).slice(0, 40)}`);
  assert.equal((await call('/api/me', { token: cookie.split('=')[1] })).status, 401, 'the panel session is no use anywhere else');
});

test('the admin account cannot be entered with an email code or Google', async () => {
  await call('/api/auth/otp/request', { method: 'POST', body: { channel: 'email', target: 'boss@x.dev' } });
  assert.equal((await call('/api/auth/otp/verify', { method: 'POST', body: { channel: 'email', target: 'boss@x.dev', code: codes.at(-1).code } })).status, 401);
  assert.equal((await call('/api/auth/google', { method: 'POST', body: { credential: 'x' } })).status, 401);
});

test('guessing is stopped after five tries, and signing out ends the session everywhere', async () => {
  const c = await createApp({ dbPath: ':memory:', autosim: false, secret: 's', redisUrl: null, llm: null, voice: null, adminEmail: 'boss@x.dev', adminPassword: PASS }); await c.listen(0); const keep = base; base = `http://127.0.0.1:${c.server.address().port}`;
  try {
    const mine = jar(await enter()), other = jar(await enter()); assert.equal((await call('/api/admin/logout', { method: 'POST', cookie: mine })).status, 204);
    for (const k of [mine, other]) assert.equal((await call('/api/admin/overview', { cookie: k })).status, 401);
    for (let i = 0; i < 5; i++) assert.equal((await enter('boss@x.dev', `guess-number-${i}`)).status, 401);
    const r = await enter(); assert.equal(r.status, 429); assert.ok(Number(r.headers.get('retry-after')) > 0);
  } finally { base = keep; await c.close(); }
});

test('the overview tells the admin how many people use the app, and never shows an email or phone', async () => {
  const r = await get('/api/admin/overview'); assert.equal(r.status, 200); assert.equal(r.body.counts.members, 2); assert.equal(r.body.counts.joinedToday, 2); assert.equal(r.body.fansOnline, 0);
  assert.ok(r.body.wrongTries >= 1); assert.equal(r.body.upcoming.length, 20); assert.equal(r.body.live.matchNo, 1);
  const m = await get('/api/admin/members?q=ash'); assert.deepEqual(m.body.members.map((x) => x.name), ['Asha']); assert.deepEqual(Object.keys(m.body.members[0]).sort(), ['createdAt', 'early', 'id', 'muted', 'name', 'role', 'username']); assert.equal((await get('/api/admin/members?q=%25')).body.members.length, 0);
  for (const x of [r, m]) assert.doesNotMatch(x.text, /x\.dev|"email"|"phone"|98765|pass_hash|boss/);
});

test('an added match appears everywhere, later matches and their tickets move along, and open screens hear about it', async () => {
  const was = [2, 3, 4].map((n) => fixtureOf(n)); const t = await call('/api/matches/demo/events/3/tickets', { method: 'POST', token: fan, body: { stand: 'general', qty: 2 } }); assert.equal(t.status, 201);
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?matchId=demo&since=0`); await new Promise((r) => ws.on('open', r)); await new Promise((r) => setTimeout(r, 60)); const heard = new Promise((r) => ws.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'fixtures') r(m); }));
  const r = await get('/api/admin/matches', { method: 'POST', body: { home: 'india', away: 'pakistan', venue: 'Marine Drive Stadium', at: 2 } }); assert.equal(r.status, 201, r.text); assert.ok((await heard).seasons.length); ws.terminate();
  const ev = (await call('/api/matches/demo/events/2')).body; assert.deepEqual(ev.teams.map((x) => x.name), ['India', 'Pakistan']); assert.equal(ev.venue.name, 'Marine Drive Stadium'); assert.equal(ev.competition, 'International T20');
  assert.deepEqual([3, 4, 5].map((n) => fixtureOf(n)), was); const mine = (await call('/api/me/tickets', { token: fan })).body.tickets[0]; assert.equal(mine.matchNo, 4); assert.deepEqual(mine.teams, was[1].teams.map((x) => x.name));
  assert.equal((await call(`/api/series/${seriesOf(2).slug}?match=2`)).status, 200);
  const o = (await get('/api/admin/overview')).body.upcoming; assert.equal(o[0].added, true); assert.equal(o[1].added, false); assert.equal(o[2].booked, 2);
  for (let i = 0; i < 6 && ctx.store.getState('demo').innings < 5; i++) await get('/api/admin/bowl', { method: 'POST', body: { balls: 30 } });
  const played = (await call('/api/matches/demo/results')).body.results.find((x) => x.matchNo === 2); assert.deepEqual(played.teams.map((x) => x.name).sort(), ['India', 'Pakistan']);
});

test('a removed match is gone, its tickets are cancelled, and only a match that has not started can be removed', async () => {
  const cur = Math.ceil(ctx.store.getState('demo').innings / 2), n = cur + 2, next = fixtureOf(n + 1);
  await call(`/api/matches/demo/events/${n}/tickets`, { method: 'POST', token: fan, body: { stand: 'general', qty: 1 } }); const had = (await call('/api/me/tickets', { token: fan })).body.tickets.length;
  const r = await get(`/api/admin/matches/${n}`, { method: 'DELETE' }); assert.equal(r.status, 200); assert.equal(r.body.cancelled, 1); assert.equal(fixtureOf(n), next); assert.equal((await call('/api/me/tickets', { token: fan })).body.tickets.length, had - 1);
  for (const bad of [cur, 1, cur + 21, 0, 'x']) assert.equal((await get(`/api/admin/matches/${bad}`, { method: 'DELETE' })).status, 409);
});

test('a match needs two different sides from the same competition, a real ground and a free place', async () => {
  const at = Math.ceil(ctx.store.getState('demo').innings / 2) + 1, ok = { home: 'mumbai-indians', away: 'chennai-super-kings', venue: 'Gateway Oval', at };
  for (const bad of [{ away: 'mumbai-indians' }, { away: 'lahore-qalandars' }, { away: 'nobody' }, { venue: 'Nowhere' }, { at: at - 1 }, { at: at + 20 }, { at: 'x' }, { home: 'india', away: 'india-women' }]) assert.equal((await get('/api/admin/matches', { method: 'POST', body: { ...ok, ...bad } })).status, 400, JSON.stringify(bad));
  assert.equal((await get('/api/admin/matches', { method: 'POST', body: ok })).status, 201); assert.equal(seriesOf(at).slug, 'ipl'); assert.equal(fixtureOf(at).competition, 'IPL');
});

test('a removed member loses the account and everything in it; the admin cannot be removed', async () => {
  const s = (await call('/api/auth/signup', { method: 'POST', body: { email: 'gone@x.dev', password: 'password123', name: 'Gone' } })).body; await call('/api/matches/demo/chat', { method: 'POST', token: s.token, body: { text: 'hello all' } });
  assert.equal((await get(`/api/admin/members/${s.user.id}`, { method: 'DELETE' })).status, 200); assert.equal((await call('/api/me', { token: s.token })).status, 401);
  for (const t of ['chat', 'predictions', 'tickets', 'photos']) assert.equal(ctx.store.db.prepare(`SELECT COUNT(*) n FROM ${t} WHERE user_id=?`).get(s.user.id).n, 0, t);
  const boss = ctx.store.userByEmail('boss@x.dev').id; assert.equal((await get(`/api/admin/members/${boss}`, { method: 'DELETE' })).status, 409); assert.equal((await get('/api/admin/members/99999', { method: 'DELETE' })).status, 404);
});

test('added and removed matches survive a restart and a new season', () => {
  const store = new Store(':memory:'); store.ensureMatch('demo', 'x');
  try {
    const at = (d) => Date.parse(`${d}T12:00:00Z`); syncSeasons(store, at('2026-12-23')); const a = fixtureOf(3), b = fixtureOf(4);
    addMatch(store, { at: 3, home: 'india', away: 'pakistan', venue: 'Gateway Oval' }); cutMatch(store, 5); assert.equal(fixtureOf(4), a); assert.notEqual(fixtureOf(5), b);
    const now = [1, 2, 3, 4, 5, 6, 20].map((n) => fixtureOf(n)); registerSeasons(null); syncSeasons(store, at('2026-12-23')); assert.deepEqual([1, 2, 3, 4, 5, 6, 20].map((n) => fixtureOf(n)), now);
    syncSeasons(store, at('2027-03-25')); assert.deepEqual([1, 2, 3, 4, 5, 6, 20].map((n) => fixtureOf(n)), now); assert.ok(seriesBySlug('one-off-india-v-pakistan')); assert.equal(seriesBySlug('one-off-india-v-nobody'), null);
    assert.ok(TEAMS.every((t) => t.slug));
  } finally { registerSeasons(null); store.close(); }
});

test('the privacy page says what is taken, what is not, and what the admin can see', () => {
  const p = clientCode; for (const s of ['What we do not collect', 'What the admin can see', 'location', 'bank or card']) assert.ok(p.includes(s), s); assert.doesNotMatch(p, /only you can see those\.'/);
});

test('every section sits in one of five areas, says what it is for, and has its own icon', () => {
  const html = readFileSync('public/admin.html', 'utf8'), css = readFileSync('public/admin.css', 'utf8'), js = readFileSync('public/admin.js', 'utf8');
  assert.match(css, /#nav\{position:fixed;inset:auto 0 0;/, 'a bar at the bottom of a phone'); assert.match(css, /min-width:900px[^@]*#nav\{position:fixed;top:60px/, 'a list on the left of a wide screen');
  const rows = [...js.matchAll(/\['([a-z]+)', '([^']+)', ([a-z]+), (true|false), '([a-z]+)', '([^']*)'\]/g)]; assert.deepEqual(rows.map((r) => r[1]), ['home', 'live', 'matches', 'series', 'players', 'rankings', 'news', 'reports', 'notice', 'welcome', 'members', 'chat', 'predictions', 'tickets', 'problems', 'theme', 'parts', 'system', 'errors', 'security']);
  for (const [, k, , draw, , icon, sub] of rows) { assert.ok(html.includes(`id="i-${icon}"`), `icon of ${k}`); assert.match(js, new RegExp(`(function|const) ${draw}\\b`), k); if (k !== 'home') assert.ok(sub.length > 15, `${k} says what it is for`); }
  assert.equal(new Set(rows.map((r) => r[5])).size, rows.length, 'no two sections share an icon');
  for (const [, id] of js.matchAll(/ic\('([a-z]+)'\)/g)) assert.ok(html.includes(`id="i-${id}"`), `icon ${id}`);
  for (const [, k] of js.matchAll(/(?:href: '#|, ')(live|system|security|parts|notice)'/g)) assert.ok(rows.some((r) => r[1] === k), k);
  assert.match(js, /onclick: \(\) => go\(k\)/, 'tapping the section that is open takes you to its top'); assert.doesNotMatch(js, /captain|playing (11|XI)/i);
});

test('the panel signs itself out after 30 minutes without use, on the server too', () => { const js = readFileSync('public/admin.js', 'utf8'); assert.match(js, /IDLE = 30 \* 60000/); assert.match(js, /used < IDLE\) return; try \{ await api\('\/logout', 'POST'\)/); });

test('the QR code in the admin panel is drawn sharp: icons have an outline, its squares must not', () => {
  assert.match(readFileSync('public/admin.css', 'utf8'), /\.qr svg\{[^}]*stroke:none\}\.qr path\{fill:#000\}/);
});
