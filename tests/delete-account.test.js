import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { signToken } from '../src/auth.js';

const PW = 'password-one';
const open = async () => {
  const sent = {}, ctx = await createApp({ dbPath: ':memory:', autosim: false, secret: 's', redisUrl: null, llm: null, adminPassword: 'a-long-admin-password', mailer: async ({ to, code }) => { sent[to] = code; } }); await ctx.listen(0);
  const ask = async (method, path, body, token) => { const r = await fetch(`http://127.0.0.1:${ctx.server.address().port}${path}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
  return { ctx, ask, sent, join: async (email) => (await ask('POST', '/api/auth/signup', { email, password: PW, name: 'Asha' })).body.token };
};

test('a fan can delete their own account: it takes the password, and everything they left goes with it', async () => {
  const { ctx, ask, join } = await open();
  try {
    const a = await join('a@example.com'), b = await join('b@example.com'); for (const t of [a, b]) await ask('POST', '/api/matches/demo/chat', { text: 'come on' }, t); await ask('POST', '/api/matches/demo/predictions', { innings: 1, over: 0, bucket: '0-5' }, a);
    assert.equal((await ask('DELETE', '/api/me', { password: PW })).status, 401); assert.equal((await ask('DELETE', '/api/me', { password: 'not-this-one' }, a)).status, 403); assert.equal((await ask('DELETE', '/api/me', {}, a)).status, 403);
    assert.equal((await ask('GET', '/api/me', null, a)).status, 200, 'still there'); assert.equal((await ask('DELETE', '/api/me', { password: PW }, a)).status, 200);
    assert.equal((await ask('GET', '/api/me', null, a)).status, 401); assert.equal((await ask('POST', '/api/auth/login', { email: 'a@example.com', password: PW })).status, 401);
    assert.equal((await ask('GET', '/api/matches/demo/chat')).body.messages.length, 1); assert.equal((await ask('GET', '/api/matches/demo/leaderboard')).body.leaderboard.length, 0); assert.equal((await ask('GET', '/api/me', null, b)).status, 200, 'nobody else is touched');
  } finally { await ctx.close(); }
});

test('guessing the password there is stopped, the admin account stays, and an account without a password has to say so plainly', async () => {
  const { ctx, ask, join, sent } = await open();
  try {
    const a = await join('a@example.com'); for (let i = 0; i < 8; i++) await ask('DELETE', '/api/me', { password: `wrong-${i}` }, a); assert.equal((await ask('DELETE', '/api/me', { password: PW }, a)).status, 429);
    const admin = (await ask('POST', '/api/auth/login', { email: 'admin@krikbuzz.live', password: 'a-long-admin-password' })).body.token; assert.equal((await ask('DELETE', '/api/me', { password: 'a-long-admin-password' }, admin)).status, 409);
    await ask('POST', '/api/auth/otp/request', { channel: 'email', target: 'c@example.com' }); const c = (await ask('POST', '/api/auth/otp/verify', { channel: 'email', target: 'c@example.com', code: sent['c@example.com'] })).body.token;
    assert.equal((await ask('DELETE', '/api/me', {}, c)).status, 400); assert.equal((await ask('DELETE', '/api/me', { confirm: 'DELETE' }, c)).status, 200);
  } finally { await ctx.close(); }
});

test('signing out everywhere ends the other devices and keeps this one', async () => {
  const { ctx, ask, join } = await open();
  try {
    const phone = await join('a@example.com'), pc = (await ask('POST', '/api/auth/login', { email: 'a@example.com', password: PW })).body.token, r = await ask('POST', '/api/me/signout-others', {}, pc);
    assert.equal(r.status, 200); assert.equal((await ask('GET', '/api/me', null, phone)).status, 401); assert.equal((await ask('GET', '/api/me', null, r.body.token)).status, 200);
  } finally { await ctx.close(); }
});

test('a sign-in from an account that was lost never opens the account that later gets its number', async () => {
  const { ctx, ask, join } = await open();
  try {
    const now = Date.now, lost = (Date.now = () => now() - 60_000, signToken({ sub: 2, v: 0 }, 's')); Date.now = now;
    const fresh = await join('new@example.com'); assert.equal((await ask('GET', '/api/me', null, fresh)).body.user.id, 2); assert.equal((await ask('GET', '/api/me', null, lost)).status, 401);
  } finally { await ctx.close(); }
});
