import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

const open = async () => {
  const sent = {}, send = async ({ to, code }) => { sent[to] = code; };
  const ctx = await createApp({ dbPath: ':memory:', autosim: false, secret: 's', redisUrl: null, llm: null, mailer: send, sms: send, googleVerify: async (email) => ({ email, emailVerified: true, name: 'Owner' }) });
  await ctx.listen(0); const base = `http://127.0.0.1:${ctx.server.address().port}`;
  const ask = async (path, body, token) => { const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
  const byCode = async (channel, target) => { await ask('/api/auth/otp/request', { channel, target }); return ask('/api/auth/otp/verify', { channel, target, code: sent[target] }); };
  return { ctx, ask, byCode };
};
const PW = 'strangers-password', PHONE = '+919876543210';

test('someone who registered another person\'s email first is shut out when the owner proves it is theirs', async () => {
  for (const way of ['google', 'code']) {
    const { ctx, ask, byCode } = await open();
    try {
      const stranger = await ask('/api/auth/signup', { email: 'owner@example.com', password: PW, name: 'Stranger', phone: '+14155550123' });
      const owner = way === 'google' ? await ask('/api/auth/google', { credential: 'owner@example.com' }) : await byCode('email', 'owner@example.com');
      assert.equal(owner.status, 200); assert.equal((await ask('/api/me', null, owner.body.token)).status, 200);
      assert.equal((await ask('/api/me', null, stranger.body.token)).status, 401, `${way}: the stranger's session is over`);
      assert.equal((await ask('/api/auth/login', { email: 'owner@example.com', password: PW })).status, 401, `${way}: the stranger's password is gone`);
      assert.notEqual((await byCode('phone', '+14155550123')).body.user.id, owner.body.user.id, `${way}: the stranger's phone is no way back in`);
    } finally { await ctx.close(); }
  }
});

test('a phone number someone else typed into their account never lets its real owner into that account', async () => {
  const { ctx, ask, byCode } = await open();
  try {
    const stranger = await ask('/api/auth/signup', { email: 'x@example.com', password: PW, name: 'Stranger', phone: PHONE }), owner = await byCode('phone', PHONE);
    assert.equal(owner.status, 200); assert.notEqual(owner.body.user.id, stranger.body.user.id); assert.equal(owner.body.user.phone, PHONE);
    assert.equal((await ask('/api/me', null, stranger.body.token)).body.user.phone, null, 'the number moves to the person who proved it');
  } finally { await ctx.close(); }
});

test('once proved, the same person comes back to the same account every time', async () => {
  const { ctx, ask, byCode } = await open();
  try {
    const a = await byCode('email', 'me@example.com'), b = await ask('/api/auth/google', { credential: 'me@example.com' }), p = await byCode('phone', PHONE), q = await byCode('phone', PHONE);
    assert.equal(a.body.user.id, b.body.user.id); assert.equal(p.body.user.id, q.body.user.id); assert.equal((await ask('/api/me', null, a.body.token)).status, 200, 'signing in again ends nothing');
  } finally { await ctx.close(); }
});
