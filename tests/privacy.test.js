import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { Store } from '../src/store.js';
import { makePrivacy } from '../src/privacy.js';

const sent = { email: [], sms: [] };
let ctx, base;
before(async () => {
  ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 3, oversPerInnings: 3, secret: 's', googleClientId: 'cid.apps.googleusercontent.com',
    mailer: async (m) => { sent.email.push(m); }, sms: async (m) => { sent.sms.push(m); },
    googleVerify: async (cred) => { if (cred === 'good') return { email: 'Gina@Gmail.com', emailVerified: true, name: 'Gina G' }; if (cred === 'unverified') return { email: 'x@gmail.com', emailVerified: false, name: 'X' }; throw new Error('bad'); } });
  await ctx.listen(0); base = `http://127.0.0.1:${ctx.server.address().port}`;
});
after(async () => { await ctx.close(); });
const post = (p, body, headers = {}) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const get = (p, token) => fetch(base + p, { headers: token ? { authorization: `Bearer ${token}` } : {} });
const lastCode = (ch) => sent[ch].at(-1).code;
const raw = () => JSON.stringify(ctx.store.db.prepare('SELECT * FROM users').all());

test('email and phone are not stored in readable form', async () => {
  const r = await (await post('/api/auth/signup', { email: 'secret.person@example.com', password: 'Long-Enough-Pw1', name: 'Sam', phone: '+91 98765 43210' })).json();
  assert.equal(r.user.email, 'secret.person@example.com'); // the owner still sees their own details
  const rows = raw();
  assert.ok(!rows.includes('secret.person'), 'email must not appear in the table');
  assert.ok(!rows.includes('example.com'));
  assert.ok(!rows.includes('9876543210') && !rows.includes('98765'), 'phone must not appear in the table');
  const me = await (await get('/api/me', r.token)).json();
  assert.equal(me.user.email, 'secret.person@example.com');
  assert.equal(me.user.phone, '+919876543210');
});
test('an old database with readable emails is encrypted on startup and still works', () => {
  const s = new Store(':memory:'); s.ensureMatch('demo', 't');
  s.db.exec("INSERT INTO users(email,name,pass_hash,role,phone,created_at) VALUES('old@legacy.com','Old','h:h','fan','+14155550123',1)");
  const p = makePrivacy('some-key'); s.usePrivacy(p);
  const rows = JSON.stringify(s.db.prepare('SELECT * FROM users').all());
  assert.ok(!rows.includes('legacy.com') && !rows.includes('4155550123'));
  const u = s.userByEmail('old@legacy.com');
  assert.equal(u.name, 'Old'); assert.equal(u.email, 'old@legacy.com'); assert.equal(u.phone, '+14155550123');
  assert.equal(s.userByPhone('+14155550123').id, u.id);
  s.close();
});
test('an old database where several accounts share one phone number still migrates', () => {
  const s = new Store(':memory:');
  for (const [i, e] of ['a@x.com', 'B@X.com', 'c@x.com'].entries()) s.db.exec(`INSERT INTO users(email,name,pass_hash,role,phone,created_at) VALUES('${e}','U${i}','h:h','fan','+91 98765 43210',${i + 1})`);
  s.usePrivacy(makePrivacy('k'));
  assert.equal(s.userByEmail('a@x.com').phone, '+919876543210', 'the first account keeps the number, written in the standard form');
  assert.equal(s.userByEmail('b@x.com').phone, null); assert.equal(s.userByEmail('c@x.com').phone, null);
  assert.equal(s.userByPhone('+919876543210').name, 'U0');
  s.close();
});
test('opening the database with the wrong key fails loudly instead of corrupting data', () => {
  const s = new Store(':memory:'); s.usePrivacy(makePrivacy('right'));
  assert.throws(() => s.usePrivacy(makePrivacy('wrong')), /DATA_KEY/);
  s.close();
});
test('other people never see an email or phone in chat, leaderboard or match data', async () => {
  const a = await (await post('/api/auth/signup', { email: 'hidden.fan@mail.test', password: 'Long-Enough-Pw2', name: 'Hidden', phone: '+447700900123' })).json();
  await post('/api/matches/demo/chat', { text: 'hello everyone' }, { authorization: `Bearer ${a.token}` });
  const b = await (await post('/api/auth/signup', { email: 'other.fan@mail.test', password: 'Long-Enough-Pw3', name: 'Other' })).json();
  for (const path of ['/api/matches/demo/chat', '/api/matches/demo/leaderboard', '/api/matches/demo', '/api/matches']) {
    const body = await (await get(path, b.token)).text();
    assert.ok(!body.includes('hidden.fan') && !body.includes('447700900123') && !body.includes('mail.test'), path);
  }
});
test('sign-in responses are never cached', async () => {
  for (const [p, m] of [['/api/auth/config', 'GET'], ['/api/me', 'GET']]) assert.match((await fetch(base + p, { method: m })).headers.get('cache-control') ?? '', /no-store/);
});

test('email code: sent once, works once, wrong codes are limited', async () => {
  const req = await post('/api/auth/otp/request', { channel: 'email', target: 'Fan.One@Gmail.com' });
  assert.equal(req.status, 202);
  const body = await req.json(); assert.equal(body.sent, true); assert.match(body.to, /^f\*+@gmail\.com$/i); assert.ok(!JSON.stringify(body).includes('Fan.One'));
  const code = lastCode('email'); assert.match(code, /^\d{6}$/); assert.equal(sent.email.at(-1).to, 'fan.one@gmail.com');
  const wrong = await post('/api/auth/otp/verify', { channel: 'email', target: 'fan.one@gmail.com', code: code === '000000' ? '111111' : '000000' });
  assert.equal(wrong.status, 401);
  const ok = await post('/api/auth/otp/verify', { channel: 'email', target: 'fan.one@gmail.com', code });
  assert.equal(ok.status, 200);
  const s = await ok.json(); assert.ok(s.token); assert.equal(s.user.email, 'fan.one@gmail.com'); assert.equal(s.user.role, 'fan');
  assert.equal((await post('/api/auth/otp/verify', { channel: 'email', target: 'fan.one@gmail.com', code })).status, 401, 'a code works once');
});
test('after five wrong tries the code is dead, even if the right one is then entered', async () => {
  await post('/api/auth/otp/request', { channel: 'email', target: 'tries@gmail.com' });
  const code = lastCode('email'), bad = code === '123456' ? '654321' : '123456';
  for (let i = 0; i < 5; i++) assert.equal((await post('/api/auth/otp/verify', { channel: 'email', target: 'tries@gmail.com', code: bad }, { 'x-forwarded-for': `1.1.1.${i}` })).status, 401);
  assert.equal((await post('/api/auth/otp/verify', { channel: 'email', target: 'tries@gmail.com', code })).status, 401);
});
test('an expired code is refused', async () => {
  await post('/api/auth/otp/request', { channel: 'email', target: 'late@gmail.com' });
  const code = lastCode('email'); ctx.store.db.exec('UPDATE otps SET expires=1');
  assert.equal((await post('/api/auth/otp/verify', { channel: 'email', target: 'late@gmail.com', code })).status, 401);
});
test('codes cannot be requested faster than the cooldown, and unknown or known addresses look the same', async () => {
  const first = await post('/api/auth/otp/request', { channel: 'email', target: 'cool@gmail.com' });
  const again = await post('/api/auth/otp/request', { channel: 'email', target: 'cool@gmail.com' });
  assert.equal(first.status, 202); assert.equal(again.status, 429); assert.ok(Number(again.headers.get('retry-after')) > 0);
  const known = await (await post('/api/auth/otp/request', { channel: 'email', target: 'fan.one@gmail.com' })).json();
  const unknown = await (await post('/api/auth/otp/request', { channel: 'email', target: 'nobody.at.all@gmail.com' })).json();
  assert.deepEqual(Object.keys(known).sort(), Object.keys(unknown).sort());
});
test('bad channels, addresses and numbers are rejected before anything is sent', async () => {
  const n = sent.email.length + sent.sms.length;
  for (const b of [{ channel: 'fax', target: 'a@b.co' }, { channel: 'email', target: 'not-an-email' }, { channel: 'phone', target: '12345' }, { channel: 'phone', target: '9876543210' }, { channel: 'email' }, {}])
    assert.equal((await post('/api/auth/otp/request', b)).status, 400, JSON.stringify(b));
  assert.equal(sent.email.length + sent.sms.length, n);
});
test('phone code creates an account once and signs the same person back in', async () => {
  await post('/api/auth/otp/request', { channel: 'phone', target: '+91 98765 11111' });
  assert.equal(sent.sms.at(-1).to, '+919876511111');
  const a = await (await post('/api/auth/otp/verify', { channel: 'phone', target: '+919876511111', code: lastCode('sms') })).json();
  assert.ok(a.token); assert.equal(a.user.phone, '+919876511111'); assert.equal(a.user.email, null);
  await post('/api/auth/otp/request', { channel: 'phone', target: '+919876511111' }, { 'x-forwarded-for': '9.9.9.9' });
  ctx.store.db.exec('UPDATE otps SET sent_at=1');
  const b = await (await post('/api/auth/otp/verify', { channel: 'phone', target: '+919876511111', code: lastCode('sms') })).json();
  assert.equal(b.user.id, a.user.id);
});
test('google sign-in checks the token and the email is verified', async () => {
  assert.equal((await post('/api/auth/google', { credential: 'forged' })).status, 401);
  assert.equal((await post('/api/auth/google', { credential: 'unverified' })).status, 401);
  assert.equal((await post('/api/auth/google', {})).status, 400);
  const g = await (await post('/api/auth/google', { credential: 'good' })).json();
  assert.equal(g.user.email, 'gina@gmail.com'); assert.equal(g.user.name, 'Gina G');
  await post('/api/auth/otp/request', { channel: 'email', target: 'gina@gmail.com' });
  const o = await (await post('/api/auth/otp/verify', { channel: 'email', target: 'gina@gmail.com', code: lastCode('email') })).json();
  assert.equal(o.user.id, g.user.id, 'the same verified email is the same account');
});
test('what the sign-in page may offer', async () => {
  const c = await (await get('/api/auth/config')).json();
  assert.deepEqual(c, { google: 'cid.apps.googleusercontent.com', email: true, phone: true });
});
test('a code-only account cannot sign in with a password', async () => {
  const r = await post('/api/auth/login', { email: 'gina@gmail.com', password: 'anything-at-all' });
  assert.equal(r.status, 401);
});
test('in production, a channel with no sender reports it is unavailable instead of printing codes', async () => {
  const p = await createApp({ dbPath: ':memory:', autosim: false, production: true, secret: 's', dataKey: 'k'.repeat(32), adminPassword: 'Str0ng-Enough-Passphrase' });
  await p.listen(0); const b = `http://127.0.0.1:${p.server.address().port}`;
  const r = await fetch(b + '/api/auth/otp/request', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel: 'email', target: 'a@gmail.com' }) });
  assert.equal(r.status, 503);
  assert.deepEqual(await (await fetch(b + '/api/auth/config')).json(), { google: null, email: false, phone: false });
  await p.close();
});
