import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { createApp } from '../src/app.js';
import { hashPassword, verifyPassword, isWeak } from '../src/auth.js';

const old = (pw) => { const salt = randomBytes(16); return `${salt.toString('hex')}:${scryptSync(pw, salt, 64).toString('hex')}`; }; // how passwords were saved before

test('a password saved at the old strength still works, and is saved stronger at the next sign-in without signing anyone out', async () => {
  const ctx = await createApp({ dbPath: ':memory:', autosim: false, secret: 's', redisUrl: null, llm: null }); await ctx.listen(0); const at = `http://127.0.0.1:${ctx.server.address().port}/api`;
  const login = async (password) => { const r = await fetch(`${at}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'a@example.com', password }) }); return { status: r.status, token: (await r.json()).token }; };
  try {
    const u = ctx.store.createUser({ email: 'a@example.com', name: 'A', passHash: old('password-one') });
    assert.equal((await login('password-two')).status, 401); assert.ok(isWeak(ctx.store.passHash(u.id))); const first = await login('password-one'); assert.equal(first.status, 200); assert.equal(isWeak(ctx.store.passHash(u.id)), false);
    assert.equal((await login('password-one')).status, 200); assert.equal((await login('password-two')).status, 401); assert.equal((await fetch(`${at}/me`, { headers: { authorization: `Bearer ${first.token}` } })).status, 200);
  } finally { await ctx.close(); }
});

test('many passwords checked at once all get the right answer', async () => {
  const h = await hashPassword('right-one'); const said = await Promise.all(Array.from({ length: 12 }, (_, i) => verifyPassword(i % 3 ? 'wrong-one' : 'right-one', h))); assert.deepEqual(said, said.map((_, i) => i % 3 === 0));
  assert.equal(await verifyPassword('!', '!'), false); assert.equal(await verifyPassword('x', ''), false);
});

test('a page may only open live connections to this site', async () => {
  const ctx = await createApp({ dbPath: ':memory:', autosim: false, secret: 's', redisUrl: null, llm: null }); await ctx.listen(0);
  try { const host = `127.0.0.1:${ctx.server.address().port}`, connect = (await fetch(`http://${host}/`)).headers.get('content-security-policy').match(/connect-src ([^;]*)/)[1]; assert.equal(connect.trim(), `'self' ws://${host} wss://${host}`); } finally { await ctx.close(); }
});
