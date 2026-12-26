import { createCipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../src/app.js';
import { createBackup } from '../src/backup.js';
import { Store } from '../src/store.js';

let ctx, base, n = 0, hop = 0;
const call = async (p, { method = 'GET', body, token } = {}) => { const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.${(++hop) >> 8}.${hop & 255}`, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) }); const text = await r.text(); return { status: r.status, text, body: JSON.parse(text || 'null') }; };
const join_ = (username, more = {}) => call('/api/auth/signup', { method: 'POST', body: { email: `u${++n}@x.dev`, password: 'password123', name: 'Asha', ...(username === undefined ? {} : { username }), ...more } });
const pick = (token, username) => call('/api/me', { method: 'PATCH', token, body: { username } });
before(async () => { ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 1, secret: 's', redisUrl: null, llm: null, voice: null, trustProxy: 1 }); await ctx.listen(0); base = `http://127.0.0.1:${ctx.server.address().port}`; });
after(() => ctx.close());

test('a user ID is chosen at sign-up and belongs to one account only, whatever the capitals', async () => {
  const a = await join_('Asha_99'); assert.equal(a.status, 201); assert.equal(a.body.user.username, 'Asha_99'); assert.equal(a.body.user.usernameChosen, true);
  for (const same of ['Asha_99', 'asha_99', 'ASHA_99', ' Asha_99 ']) { const r = await join_(same); assert.equal(r.status, 409, same); assert.equal(r.body.error.code, 'username_taken'); }
});

test('only letters, numbers and underscore make a user ID, 3 to 20 of them', async () => {
  for (const bad of ['', 'ab', 'a'.repeat(21), 'a b', 'a-b-c', 'a.b.c', 'é_name', 'राम_1', 'a@b_c', '<b>x</b>', 12345, null, ['abc'], {}]) { const r = await join_(bad); assert.equal(r.status, 400, JSON.stringify(bad)); assert.equal(r.body.error.code, 'invalid_username'); }
  for (const good of ['abc', '123', '___', 'A_1', 'z'.repeat(20)]) assert.equal((await join_(good)).status, 201, good);
});

test('names that look like the people who run the app cannot be taken', async () => { for (const x of ['admin', 'Admin', 'KRIKBUZZ', 'support', 'official']) assert.equal((await join_(x)).status, 409, x); });

test('two people asking for the same user ID at the same moment: one gets it', async () => {
  const r = await Promise.all(Array.from({ length: 6 }, () => join_('Race_1'))); assert.deepEqual(r.map((x) => x.status).sort(), [201, 409, 409, 409, 409, 409]); for (const x of r) if (x.status === 409) assert.equal(x.body.error.code, 'username_taken');
});

test('the contract sign-up without a user ID still works: a free one is given, and can be replaced once', async () => {
  const a = (await join_()).body, b = (await join_()).body; assert.match(a.user.username, /^fan_[a-z0-9]{6}$/); assert.notEqual(a.user.username, b.user.username); assert.equal(a.user.usernameChosen, false);
  assert.equal((await pick(a.token, 'asha_99')).status, 409); assert.equal((await pick(a.token, 'no spaces')).status, 400);
  const ok = await pick(a.token, 'Ravi_7'); assert.equal(ok.status, 200); assert.equal(ok.body.user.username, 'Ravi_7'); assert.equal(ok.body.user.usernameChosen, true);
  const again = await pick(a.token, 'Ravi_8'); assert.equal(again.status, 409); assert.equal(again.body.error.code, 'username_fixed'); assert.equal((await pick(a.token, 'Ravi_7')).status, 200, 'sending the same one again is no change');
  assert.equal((await call('/api/me', { method: 'PATCH', token: b.token, body: { name: 'Bela', username: 'Ravi_7' } })).status, 409); assert.equal((await call('/api/me', { token: b.token })).body.user.name, 'Asha', 'nothing is half saved');
});

test('the user ID of a deleted account is never given to someone else, and is kept only scrambled', async () => {
  const a = (await join_('Gone_1')).body; assert.equal((await call('/api/me', { method: 'DELETE', token: a.token, body: { password: 'password123' } })).status, 200);
  assert.equal((await join_('gone_1')).status, 409); assert.doesNotMatch(JSON.stringify(ctx.store.db.prepare('SELECT * FROM used_ids').all()), /gone_1/i);
});

test('the form can ask whether a user ID is free, and learns nothing else', async () => {
  await join_('Taken_5'); const ask = async (x) => (await call(`/api/auth/user-id/${encodeURIComponent(x)}`)).body;
  assert.deepEqual(await ask('Free_5'), { available: true }); const no = await ask('taken_5'); assert.deepEqual(Object.keys(no).sort(), ['available', 'message']); assert.equal(no.available, false); assert.equal((await ask('a b')).available, false);
});

test('other fans never see a user ID they were not shown: chat and leaderboard keep to the name', async () => { const a = (await join_('Quiet_1')).body; await call('/api/matches/demo/chat', { method: 'POST', token: a.token, body: { text: 'hello' } }); assert.doesNotMatch((await call('/api/matches/demo/chat')).text + (await call('/api/matches/demo/leaderboard')).text, /Quiet_1/); });

const dir = mkdtempSync(join(tmpdir(), 'kb-id-')); after(() => { try { rmSync(dir, { recursive: true, force: true }); } catch {} });
test('accounts made before user IDs existed get one each, and keep it', () => {
  const file = join(dir, 'old.db'), old = new DatabaseSync(file);
  old.exec("CREATE TABLE users(id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, pass_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'fan', created_at INTEGER NOT NULL)");
  for (let i = 0; i < 30; i++) old.prepare('INSERT INTO users(email,name,pass_hash,role,created_at) VALUES(?,?,?,?,1)').run(`e${i}`, 'Fan', 'x', i ? 'fan' : 'admin'); old.close();
  const ids = () => { const s = new Store(file), r = s.db.prepare('SELECT username FROM users ORDER BY id').all().map((x) => x.username); s.close(); return r; };
  const a = ids(); assert.equal(new Set(a).size, 30); assert.equal(a[0], 'admin'); assert.ok(a.slice(1).every((x) => /^fan_/.test(x))); assert.deepEqual(ids(), a);
});

const store = () => { const data = new Map(); return { data, get: async (k) => data.get(k) ?? null, set: async (k, v) => { data.set(k, v); } }; }, fanOf = (name, username) => ({ email: `${name}@x.dev`, name, passHash: 'x', username });
test('user IDs, also the used ones, come back from the backup', async () => {
  const client = store(), one = createBackup({ client, key: 'k', gapMs: 1e9, soonMs: 0, idleMs: 1e9 }), a = new Store(join(dir, 'a.db')); await one.restore(join(dir, 'a.db')); await one.tick(a);
  const gone = a.createUser(fanOf('B', 'Second_1')); a.createUser(fanOf('C', 'Third_1')); a.asServer(() => a.deleteUser(gone.id)); await one.tick(a); a.close(); assert.equal(client.data.size, 2, 'a whole copy and a small one on top');
  await createBackup({ client, key: 'k' }).restore(join(dir, 'c.db')); const c = new Store(join(dir, 'c.db')); assert.equal(c.userByUsername('third_1')?.name, 'C'); assert.equal(c.usernameFree('second_1'), false); c.close();
});

test('a backup made by the version before user IDs is read in full', async () => {
  const client = store(), one = createBackup({ client, key: 'k' }), a = new Store(join(dir, 'd.db')); await one.restore(join(dir, 'd.db')); a.createUser(fanOf('A'));
  a.db.exec('DROP INDEX users_username; ALTER TABLE users DROP COLUMN username; ALTER TABLE users DROP COLUMN username_set; DROP TABLE used_ids'); assert.equal(await one.save(a), true);
  const users = a.db.prepare('SELECT * FROM users').all(), copyId = a.getMeta('copy_id'); a.close(); users.push({ ...users[0], id: 2, email: 'later', name: 'Later' }); // joined after the whole copy
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', Buffer.from(hkdfSync('sha256', 'k', 'krikbuzz', 'snapshot', 32)), iv), body = Buffer.concat([c.update(gzipSync(JSON.stringify({ copyId, tables: { users, predictions: [], chat: [], tickets: [], push_subs: [], meta: [] } }))), c.final()]);
  client.data.set('krikbuzz:people', Buffer.concat([iv, c.getAuthTag(), body]).toString('base64'));
  await createBackup({ client, key: 'k' }).restore(join(dir, 'e.db')); const e = new Store(join(dir, 'e.db')), got = e.db.prepare('SELECT name,username FROM users ORDER BY id').all(); e.close();
  assert.deepEqual(got.map((x) => x.name), ['A', 'Later']); assert.ok(got.every((x) => /^fan_/.test(x.username)));
});
