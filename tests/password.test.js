import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

const sent = [];
let ctx, base;
before(async () => {
  ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 3, oversPerInnings: 3, secret: 's', adminEmail: 'boss@pw.dev', adminPassword: 'Env-Admin-Password-1', mailer: async (m) => { sent.push(m); } });
  await ctx.listen(0); base = `http://127.0.0.1:${ctx.server.address().port}`;
});
after(async () => { await ctx.close(); });
const call = async (p, { method = 'POST', body, token } = {}) => {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
const signup = async (email) => (await call('/api/auth/signup', { body: { email, name: 'Pat', password: 'First-Password1' } })).body.token;
const change = (token, current, next) => call('/api/me/password', { token, body: { current, next } });
const me = (token) => call('/api/me', { method: 'GET', token });

test('changing the password needs a sign-in and the right current password', async () => {
  assert.equal((await change(null, 'First-Password1', 'Second-Password2')).status, 401);
  const t = await signup('a@pw.dev');
  assert.equal((await change(t, 'not-the-password', 'Second-Password2')).status, 403);
  assert.equal((await change(t, undefined, 'Second-Password2')).status, 403);
  assert.equal((await call('/api/auth/login', { body: { email: 'a@pw.dev', password: 'First-Password1' } })).status, 200);
});

test('the new password must be 8 to 128 characters and different', async () => {
  const t = await signup('b@pw.dev');
  for (const bad of ['short', 'x'.repeat(129), 'First-Password1', undefined]) assert.equal((await change(t, 'First-Password1', bad)).status, 400, String(bad).slice(0, 12));
});

test('after a change only the new password works, this device stays signed in and every other device is signed out', async () => {
  const other = await signup('c@pw.dev'), mine = (await call('/api/auth/login', { body: { email: 'c@pw.dev', password: 'First-Password1' } })).body.token;
  const r = await change(mine, 'First-Password1', 'Second-Password2');
  assert.equal(r.status, 200); assert.equal(typeof r.body.token, 'string');
  assert.ok(!JSON.stringify(r.body).includes('pass_hash'));
  assert.equal((await me(r.body.token)).status, 200);
  assert.equal((await me(other)).status, 401); assert.equal((await me(mine)).status, 401);
  assert.equal((await call('/api/auth/login', { body: { email: 'c@pw.dev', password: 'First-Password1' } })).status, 401);
  assert.equal((await call('/api/auth/login', { body: { email: 'c@pw.dev', password: 'Second-Password2' } })).status, 200);
});

test('guessing the current password is locked after 8 wrong tries, even with the right one', async () => {
  const t = await signup('d@pw.dev');
  for (let i = 0; i < 8; i++) assert.equal((await change(t, `wrong-${i}-guess`, 'Second-Password2')).status, 403);
  assert.equal((await change(t, 'First-Password1', 'Second-Password2')).status, 429);
});

test('an account made with a code has no password to change, and the profile says so', async () => {
  await call('/api/auth/otp/request', { body: { channel: 'email', target: 'code@pw.dev' } });
  const t = (await call('/api/auth/otp/verify', { body: { channel: 'email', target: 'code@pw.dev', code: sent.at(-1).code } })).body.token;
  assert.equal((await me(t)).body.hasPassword, false);
  assert.equal((await change(t, '!', 'Second-Password2')).status, 409);
  assert.equal((await me(await signup('e@pw.dev'))).body.hasPassword, true);
});

test('the admin password set in the server settings is not changed from the app', async () => {
  const t = (await call('/api/auth/login', { body: { email: 'boss@pw.dev', password: 'Env-Admin-Password-1' } })).body.token;
  assert.ok(t); assert.equal((await change(t, 'Env-Admin-Password-1', 'Second-Password2')).status, 409);
});

test('a password change counts as something worth backing up', () => {
  const s = ctx.store, before = s.peopleMark(), id = s.userByEmail('b@pw.dev').id;
  s.setPassword(id, 'x:y'); assert.notEqual(s.peopleMark(), before);
});
