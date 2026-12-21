import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

let ctx, base;
before(async () => { ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 3, oversPerInnings: 3, secret: 's' }); await ctx.listen(0); base = `http://127.0.0.1:${ctx.server.address().port}`; });
after(async () => { await ctx.close(); });

for (const path of ['/', '/api/health', '/app.js', '/api/nope']) {
  test(`browser protections are set on ${path}`, async () => {
    const h = (await fetch(base + path)).headers, csp = h.get('content-security-policy') ?? '';
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /script-src 'self'(;|$)/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.match(csp, /object-src 'none'/);
    assert.equal(h.get('x-frame-options'), 'DENY');
    assert.equal(h.get('x-content-type-options'), 'nosniff');
    assert.equal(h.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.match(h.get('permissions-policy') ?? '', /geolocation=\(\)/);
    assert.equal(h.get('x-powered-by'), null);
  });
}
test('the policy still lets the page load its fonts and open the live socket', async () => {
  const csp = (await fetch(base + '/')).headers.get('content-security-policy');
  assert.match(csp, /font-src[^;]*fonts\.gstatic\.com/);
  assert.match(csp, /style-src[^;]*fonts\.googleapis\.com/);
  assert.match(csp, /connect-src[^;]*'self'[^;]*ws:/);
});
test('HSTS is sent only when the request came in over https', async () => {
  assert.equal((await fetch(base + '/api/health')).headers.get('strict-transport-security'), null);
  const h = (await fetch(base + '/api/health', { headers: { 'x-forwarded-proto': 'https' } })).headers;
  assert.match(h.get('strict-transport-security') ?? '', /max-age=\d+/);
});
test('production refuses to start with the published default admin password', async () => {
  await assert.rejects(createApp({ dbPath: ':memory:', autosim: false, production: true, secret: 's' }), /ADMIN_PASSWORD/);
  await assert.rejects(createApp({ dbPath: ':memory:', autosim: false, production: true, secret: 's', adminPassword: 'short' }), /ADMIN_PASSWORD/);
  const ok = await createApp({ dbPath: ':memory:', autosim: false, production: true, secret: 's', dataKey: 'k'.repeat(32), adminPassword: 'Str0ng-Enough-Passphrase' });
  await ok.close();
});
test('a malformed or oversized JSON body is a clean 4xx, not a crash', async () => {
  const bad = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{nope' });
  assert.equal(bad.status, 400);
  const big = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'a'.repeat(20000) }) });
  assert.equal(big.status, 413);
  assert.equal((await fetch(base + '/api/health')).status, 200);
});

const post = (p, body, headers = {}) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('an account locks after repeated wrong passwords, even when the attempts come from different addresses', async () => {
  await post('/api/auth/signup', { email: 'lock@example.com', password: 'Right-Password-1', name: 'Lock' });
  for (let i = 0; i < 8; i++) assert.equal((await post('/api/auth/login', { email: 'lock@example.com', password: `wrong-${i}-pw` }, { 'x-forwarded-for': `10.0.0.${i}` })).status, 401);
  const locked = await post('/api/auth/login', { email: 'lock@example.com', password: 'Right-Password-1' }, { 'x-forwarded-for': '10.9.9.9' });
  assert.equal(locked.status, 429);
  assert.ok(Number(locked.headers.get('retry-after')) > 0);
});
test('locking one account does not affect another', async () => {
  await post('/api/auth/signup', { email: 'other@example.com', password: 'Right-Password-2', name: 'Other' });
  assert.equal((await post('/api/auth/login', { email: 'other@example.com', password: 'Right-Password-2' })).status, 200);
});
test('a spoofed X-Forwarded-For cannot dodge the per-address limit when no proxy is trusted', async () => {
  let last;
  for (let i = 0; i < 25; i++) last = await post('/api/auth/login', { email: `nobody${i}@example.com`, password: 'whatever-pw' }, { 'x-forwarded-for': `203.0.113.${i}` });
  assert.equal(last.status, 429);
});
test('unknown and known emails are answered with the same message', async () => {
  const a = await (await post('/api/auth/login', { email: 'ghost@example.com', password: 'whatever-pw' }, { 'x-forwarded-for': '198.51.100.1' })).json();
  const b = await (await post('/api/auth/login', { email: 'other@example.com', password: 'not-the-password' }, { 'x-forwarded-for': '198.51.100.2' })).json();
  assert.deepEqual(a, b);
});
test('production needs a data key so customers\' details can be protected', async () => {
  const keep = process.env.DATA_KEY; delete process.env.DATA_KEY;
  try { await assert.rejects(createApp({ dbPath: ':memory:', autosim: false, production: true, secret: 's', adminPassword: 'Str0ng-Enough-Passphrase' }), /DATA_KEY/); }
  finally { if (keep !== undefined) process.env.DATA_KEY = keep; }
});
test('production needs a token secret from the environment', async () => {
  const keep = process.env.TOKEN_SECRET; delete process.env.TOKEN_SECRET;
  try { await assert.rejects(createApp({ dbPath: ':memory:', autosim: false, production: true, adminPassword: 'Str0ng-Enough-Passphrase' }), /TOKEN_SECRET/); }
  finally { if (keep !== undefined) process.env.TOKEN_SECRET = keep; }
});

test('google\'s sign-in script is allowed only when a client ID is configured, and nothing else is loosened', async () => {
  const plain = (await fetch(base + '/')).headers.get('content-security-policy');
  assert.ok(!plain.includes('accounts.google.com'));
  const g = await createApp({ dbPath: ':memory:', autosim: false, secret: 's', googleClientId: 'cid' }); await g.listen(0);
  const csp = (await fetch(`http://127.0.0.1:${g.server.address().port}/`)).headers.get('content-security-policy'); await g.close();
  assert.match(csp, /script-src 'self' https:\/\/accounts\.google\.com\/gsi\/client(;|$)/); assert.match(csp, /frame-src https:\/\/accounts\.google\.com\/gsi\//);
  assert.ok(!/script-src[^;]*unsafe/.test(csp)); assert.match(csp, /frame-ancestors 'none'/);
});
