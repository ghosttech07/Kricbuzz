import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

let ctx, base, cookie;
const call = (path, { method = 'GET', t, c, b } = {}) => fetch(base + path, { method, headers: { ...(b ? { 'content-type': 'application/json' } : {}), ...(t ? { authorization: `Bearer ${t}` } : {}), ...(c ? { cookie: c, 'x-admin-panel': '1' } : {}) }, body: b ? JSON.stringify(b) : undefined });
const join = async (email, name) => (await call('/api/auth/signup', { method: 'POST', b: { email, password: 'demo-pass-1', name } })).json();
before(async () => {
  ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 4, secret: 's', adminEmail: 'boss@x.dev', adminPassword: 'boss-pass-123' }); await ctx.listen(0); base = `http://127.0.0.1:${ctx.server.address().port}`;
  const r = await call('/api/admin/login', { method: 'POST', b: { email: 'boss@x.dev', password: 'boss-pass-123' }, c: 'x=1' }); assert.equal(r.status, 200, await r.clone().text()); cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => ctx.close());

test('a fan or a visitor can report a problem, the admin reads it, and only the admin', async () => {
  const fan = await join('a@f.dev', 'Asha');
  assert.equal((await call('/api/problems', { method: 'POST', t: fan.token, b: { text: 'The graph does not open on my phone', page: '#/match/graphs' } })).status, 201);
  assert.equal((await call('/api/problems', { method: 'POST', b: { text: 'Score stuck <b>here</b>', page: 'javascript:alert(1)' } })).status, 201);
  for (const o of [{}, { t: fan.token }]) assert.ok([401, 403].includes((await call('/api/admin/problems', o)).status));
  const { problems } = await (await call('/api/admin/problems', { c: cookie })).json();
  assert.deepEqual(problems.map((p) => [p.name, p.text, p.page]), [[null, 'Score stuck <b>here</b>', null], ['Asha', 'The graph does not open on my phone', '#/match/graphs']]);
  assert.doesNotMatch(JSON.stringify(problems), /a@f\.dev/);
});

test('reports are kept encrypted, leave with the account, and the admin can remove one', async () => {
  const fan = await join('c@f.dev', 'Chitra'); await call('/api/problems', { method: 'POST', t: fan.token, b: { text: 'My number is 98765 43210, call me' } });
  assert.doesNotMatch(ctx.store.getMeta('problems'), /98765/);
  const list = async () => (await (await call('/api/admin/problems', { c: cookie })).json()).problems;
  assert.equal((await list())[0].name, 'Chitra'); ctx.store.asServer(() => ctx.store.deleteUser(fan.user.id)); assert.ok((await list()).every((p) => !p.text.includes('98765')));
  const [first] = await list(); assert.equal((await call(`/api/admin/problems/${first.id}`, { method: 'DELETE', c: cookie })).status, 200); assert.ok((await list()).every((p) => p.id !== first.id));
  assert.equal((await call('/api/admin/problems/nope', { method: 'DELETE', c: cookie })).status, 404);
});

test('an empty or huge report is refused, and nobody can flood the list', async () => {
  for (const text of ['', '   ', 'abc', 'x'.repeat(601), 5, null]) assert.equal((await call('/api/problems', { method: 'POST', b: { text } })).status, 400);
  const got = []; for (let i = 0; i < 8; i++) got.push((await call('/api/problems', { method: 'POST', b: { text: `Something is wrong ${i}` } })).status);
  assert.ok(got.includes(429)); assert.equal(got.at(-1), 429);
});
