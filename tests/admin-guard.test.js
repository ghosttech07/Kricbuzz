import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';

const PASS = 'Str0ng-Admin-Pass', B = { 'content-type': 'application/json' }; let ctx, base, fan, cookie;
const start = async (o = {}) => { const c = await createApp({ dbPath: ':memory:', autosim: false, seed: 1, secret: 's', redisUrl: null, llm: null, voice: null, adminEmail: 'boss@x.dev', adminPassword: PASS, ...o }); await c.listen(0); return [c, `http://127.0.0.1:${c.server.address().port}`]; };
const call = async (p, { method = 'GET', body, token, admin, headers = {}, at = base } = {}) => { const r = await fetch(at + p, { method, headers: { ...B, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(admin ? { 'x-admin-panel': '1', cookie } : {}), ...headers }, body: body && JSON.stringify(body) }); const text = await r.text(); let b = null; try { b = JSON.parse(text); } catch {} return { status: r.status, body: b, text, headers: r.headers }; };
before(async () => {
  [ctx, base] = await start(); fan = (await call('/api/auth/signup', { method: 'POST', body: { email: 'private@x.dev', password: 'password123', name: 'Asha' } })).body;
  cookie = (await call('/api/admin/login', { method: 'POST', body: { email: 'boss@x.dev', password: PASS } })).headers.get('set-cookie').split(';')[0];
});
after(() => ctx.close());

test('guessing the admin password from many addresses is stopped, while the address the admin used before still gets in', async () => {
  const [c, at] = await start({ trustProxy: 1 }); try {
    const go = (from, password, path = '/api/admin/login') => call(path, { at, method: 'POST', body: { email: 'boss@x.dev', password }, headers: { 'x-forwarded-for': from } });
    assert.equal((await go('10.9.9.9', PASS)).status, 200); let checked = 0;
    for (let i = 0; i < 40; i++) if ((await go(`10.0.${i}.1`, `guess-${i}`)).status === 401) checked++;
    assert.ok(checked <= 30, `${checked} guesses were checked`); assert.equal((await go('10.1.1.1', PASS)).status, 429, 'a new address waits, even with the right password');
    assert.equal((await go('10.9.9.9', PASS)).status, 200, 'the owner is not shut out');
  } finally { await c.close(); }
});

test('wrong tries on the admin email through the fan sign-in are counted for the admin too, and signing in is written down', async () => {
  const n = async () => (await call('/api/admin/overview', { admin: true })).body, was = (await n()).wrongTries; await call('/api/auth/login', { method: 'POST', body: { email: 'boss@x.dev', password: 'nope-nope' } });
  const o = await n(); assert.equal(o.wrongTries, was + 1); assert.ok(o.log.some((x) => x.text === 'Signed in to the admin panel'));
});

test('every way of writing the address of the admin page gets the same rules', async () => {
  const get = (path) => new Promise((r) => http.get({ host: '127.0.0.1', port: new URL(base).port, path }, (x) => { x.resume(); r(x); }));
  for (const p of ['/admin', '/admin/', '/ADMIN', '/admin.html', '/%61dmin', '/%61dmin.html', '//admin', '/Admin.html']) { const r = await get(p); if (r.statusCode !== 200) continue; assert.match(r.headers['cache-control'], /no-store/, p); assert.match(r.headers['x-robots-tag'] ?? '', /noindex/, p); }
});

test('no other website is told it may read the admin API', async () => {
  for (const method of ['GET', 'OPTIONS']) for (const p of ['/api/admin/overview', '/api/Admin/overview']) { const r = await call(p, { method, headers: { origin: 'https://evil.example' } }); assert.equal(r.headers.get('access-control-allow-origin'), null, `${method} ${p}`); assert.match(r.headers.get('cache-control'), /no-store/); }
  assert.equal((await call('/api/matches')).headers.get('access-control-allow-origin'), '*', 'the rest of the contract stays open to test tools');
});

test('the admin can stop one fan from chatting, from the message or from the member, and let them chat again', async () => {
  const say = (text) => call('/api/matches/demo/chat', { method: 'POST', token: fan.token, body: { text } }), id = (await say('hello there')).body.message.id;
  assert.equal((await call(`/api/admin/chat/${id}/mute`, { method: 'POST', token: fan.token })).status, 401); assert.equal((await call(`/api/admin/chat/${id}/mute`, { method: 'POST', admin: true })).status, 200);
  const no = await say('me again'); assert.equal(no.status, 403); assert.equal(no.body.error.code, 'muted'); assert.equal((await call('/api/me', { token: fan.token })).status, 200, 'everything else goes on');
  const row = async () => (await call('/api/admin/members?q=asha', { admin: true })).body.members[0]; assert.equal((await row()).muted, true); assert.doesNotMatch((await call('/api/matches')).text, /"muted"/);
  assert.equal((await call(`/api/admin/members/${fan.user.id}/chat`, { method: 'PUT', admin: true, body: { on: true } })).status, 200); assert.equal((await row()).muted, false); assert.equal((await say('thanks')).status, 201);
  assert.equal((await call('/api/admin/chat/99999/mute', { method: 'POST', admin: true })).status, 404); const boss = ctx.store.userByEmail('boss@x.dev').id; assert.equal((await call(`/api/admin/members/${boss}/chat`, { method: 'PUT', admin: true, body: { on: false } })).status, 409); assert.equal((await call(`/api/admin/members/${fan.user.id}/chat`, { method: 'PUT', admin: true, body: { on: 'x' } })).status, 400);
});

test('the admin sees ticket bookings as totals, without names, and can cancel those of one match', async () => {
  await call('/api/matches/demo/events/3/tickets', { method: 'POST', token: fan.token, body: { stand: 'general', qty: 2 } });
  assert.equal((await call('/api/admin/tickets')).status, 401); const r = await call('/api/admin/tickets', { admin: true }); assert.equal(r.status, 200); const m = r.body.matches.find((x) => x.matchNo === 3); assert.equal(m.seats, 2); assert.equal(m.bookings, 1); assert.ok(m.total > 0); assert.equal(r.body.seats, 2); assert.doesNotMatch(r.text, /Asha|x\.dev|"ref"|userId/);
  assert.equal((await call('/api/admin/tickets/3', { method: 'DELETE' })).status, 401); assert.equal((await call('/api/admin/tickets/3', { method: 'DELETE', admin: true })).body.cancelled, 1); assert.equal((await call('/api/me/tickets', { token: fan.token })).body.tickets.length, 0); assert.equal((await call('/api/admin/tickets/3', { method: 'DELETE', admin: true })).status, 404);
});
