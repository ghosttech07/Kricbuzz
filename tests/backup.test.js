import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../src/store.js';
import { createBackup } from '../src/backup.js';

const fake = () => { const m = new Map(); return { m, get: async (k) => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); } }; };
const inDir = async (fn) => { const d = mkdtempSync(join(tmpdir(), 'kb-')); try { await fn((n) => join(d, n)); } finally { rmSync(d, { recursive: true, force: true }); } };
const addFan = (s, email) => s.createUser({ email, name: 'Asha', passHash: 'x' });

test('a new server with an empty disk gets every account back', () => inDir(async (at) => {
  const client = fake(), a = new Store(at('a.db'));
  addFan(a, 'asha@example.com');
  const first = createBackup({ client, key: 'k1' });
  assert.equal(await first.restore(at('a.db')), 'local');
  assert.equal(await first.save(a), true); a.close();
  assert.equal(await createBackup({ client, key: 'k1' }).restore(at('b.db')), 'restored');
  const b = new Store(at('b.db'));
  assert.equal(b.userByEmail('asha@example.com').name, 'Asha'); b.close();
}));

test('the copy is encrypted: nothing readable leaves the server', () => inDir(async (at) => {
  const client = fake(), a = new Store(at('a.db')); addFan(a, 'asha@example.com');
  const b = createBackup({ client, key: 'k1' }); await b.restore(at('a.db')); await b.save(a); a.close();
  const raw = Buffer.from([...client.m.values()][0], 'base64').toString('latin1');
  assert.doesNotMatch(raw, /SQLite|asha/i);
}));

test('a good copy is never overwritten when it could not be read', () => inDir(async (at) => {
  const client = fake(), a = new Store(at('a.db')); addFan(a, 'asha@example.com');
  const ok = createBackup({ client, key: 'k1' }); await ok.restore(at('a.db')); await ok.save(a); a.close();
  const kept = [...client.m.values()][0], fresh = new Store(at('new.db'));
  for (const broken of [createBackup({ client, key: 'wrong', log: () => {} }), createBackup({ client: { get: async () => { throw new Error('down'); }, set: client.set }, key: 'k1', log: () => {} })]) {
    assert.equal(await broken.restore(at('none.db')), 'unavailable');
    assert.equal(await broken.save(fresh), false);
  }
  fresh.close();
  assert.equal([...client.m.values()][0], kept);
  assert.equal(existsSync(at('none.db')), false);
}));

test('it saves soon after a fan does something, and otherwise only now and then', () => inDir(async (at) => {
  let t = 0; const client = fake(), s = new Store(at('a.db')), b = createBackup({ client, key: 'k', now: () => t, idleMs: 600_000 });
  await b.restore(at('a.db'));
  assert.equal(await b.tick(s), true); t += 60_000;
  assert.equal(await b.tick(s), false, 'nothing new');
  addFan(s, 'new@example.com'); assert.equal(await b.tick(s), true, 'at once'); addFan(s, 'two@example.com'); t += 5_000; assert.equal(await b.tick(s), false, 'a few seconds apart at least'); t += 15_000; assert.equal(await b.tick(s), true);
  t += 600_000; assert.equal(await b.tick(s), true); s.close();
}));

test('the copy stays under the store\'s 10 MB request limit: old balls go first, then photos, and never an account', () => inDir(async (at) => {
  const client = fake(), a = new Store(at('a.db')); addFan(a, 'asha@example.com'); a.ensureMatch('demo', 'Demo'); a.db.exec('PRAGMA synchronous=OFF');
  const add = a.db.prepare("INSERT INTO meta(key,value) VALUES(?,?)"); add.run('state:x', '{}');
  const sim = new (await import('../src/simulator.js')).Simulator({ store: a, rng: Math.random, owner: 'x' }); for (let i = 0; i < 400; i++) sim.bowl();
  const all = a.lastSeq('demo'); a.asFan(1, () => a.setPhoto(1, 'image/png', Buffer.from(Array.from({ length: 60000 }, () => Math.random() * 256))));
  const b = createBackup({ client, key: 'k', keepBalls: 150, max: 70_000, log: () => {} }); await b.restore(at('a.db')); assert.equal(await b.save(a), true);
  assert.equal(a.ballsSince('demo', 0).length, all, 'the running app keeps everything'); assert.ok(a.asFan(1, () => a.photo(1))); a.close();
  await createBackup({ client, key: 'k' }).restore(at('b.db')); const s = new Store(at('b.db')); const kept = s.ballsSince('demo', 0);
  assert.ok(s.userByEmail('asha@example.com')); assert.equal(s.asFan(1, () => s.photo(1)), null); assert.equal(s.lastSeq('demo'), all); assert.ok(kept.length <= 150 && kept.length > 50); assert.equal(kept[0].innings % 2, 1, 'starts with a whole match');
  s.close();
}));

test('an app that never sleeps stays inside the host\'s free 5 GB a month', () => inDir(async (at) => {
  let t = 0, full = 0; const client = fake(), set = client.set; client.set = (k, v) => { full += k === 'krikbuzz:snapshot' ? 1 : 0; return set(k, v); }; const s = new Store(at('a.db')), b = createBackup({ client, key: 'k', now: () => t }); await b.restore(at('a.db')); addFan(s, 'asha@example.com');
  for (; t < 24 * 3600_000; t += 60_000) await b.tick(s); assert.ok(full >= 6 && full <= 9, `${full} whole copies a day, up to 4 MB each`); s.close();
}));

test('a busy hour does not use up the store\'s monthly traffic', () => inDir(async (at) => {
  let t = 0, sent = 0; const client = fake(), set = client.set; client.set = (k, v) => { sent += v.length; return set(k, v); }; const s = new Store(at('a.db')), b = createBackup({ client, key: 'k', now: () => t }); s.db.exec('PRAGMA synchronous=OFF'); await b.restore(at('a.db'));
  for (let i = 0; i < 3000; i++) addFan(s, `old${i}@example.com`); for (let i = 0; i < 360; i++) { addFan(s, `f${i}@example.com`); await b.tick(s); t += 10_000; }
  assert.ok(sent > 100_000 && sent < 20e6, `${sent} bytes in an hour of someone joining every ten seconds`); s.close();
}));

test('the live match goes on while a copy is being packed', () => inDir(async (at) => {
  const client = fake(), s = new Store(at('a.db')); addFan(s, 'asha@example.com'); const b = createBackup({ client, key: 'k' }); await b.restore(at('a.db'));
  let turns = 0, on = false; const copyTo = s.copyTo.bind(s); s.copyTo = (f) => { copyTo(f); on = true; }; const turn = () => { if (on) turns++; if (turns >= 0) t = setImmediate(turn); }; let t = setImmediate(turn);
  const set = client.set; let during = 0; client.set = async (k, v) => { during = turns; on = false; return set(k, v); }; assert.equal(await b.save(s), true); clearImmediate(t); s.close();
  assert.ok(during > 5, `the server took ${during} turns while it was packed`);
}));

test('a new account, prediction or message is safe within seconds, without copying the whole match history again', () => inDir(async (at) => {
  let t = 0; const client = fake(), a = new Store(at('a.db')); a.ensureMatch('demo', 'Demo'); addFan(a, 'first@example.com'); const b = createBackup({ client, key: 'k', now: () => t }); await b.restore(at('a.db')); assert.equal(await b.tick(a), true);
  const whole = client.m.get('krikbuzz:snapshot'); const u = addFan(a, 'second@example.com'); a.asFan(u.id, () => a.addChat('demo', u, 'hello')); a.setMeta('notice', 'x'); a.asServer(() => a.deleteUser(1)); t += 20_000; assert.equal(await b.tick(a), true); assert.equal(client.m.get('krikbuzz:snapshot'), whole);
  t += 5_000; assert.equal(await b.tick(a), false, 'nothing new'); a.close(); await createBackup({ client, key: 'k' }).restore(at('b.db')); const s = new Store(at('b.db'));
  assert.equal(s.userByEmail('second@example.com').name, 'Asha'); assert.equal(s.userByEmail('first@example.com'), null, 'a removed account stays removed'); assert.equal(s.recentChat('demo')[0].text, 'hello'); assert.equal(s.getMeta('notice'), 'x'); assert.ok(s.getState('demo')); s.close();
}));

test('an older small copy never undoes a newer full one, and a broken one does not stop the start', () => inDir(async (at) => {
  let t = 0; const client = fake(), a = new Store(at('a.db')); addFan(a, 'a@example.com'); const b = createBackup({ client, key: 'k', now: () => t }); await b.restore(at('a.db')); await b.tick(a); addFan(a, 'b@example.com'); t += 20_000; await b.tick(a);
  addFan(a, 'c@example.com'); t += 200_000; assert.equal(await b.tick(a), true); a.close(); await createBackup({ client, key: 'k' }).restore(at('b.db')); const s = new Store(at('b.db')); assert.ok(s.userByEmail('c@example.com')); s.close();
  client.m.set('krikbuzz:people', 'broken'); assert.equal(await createBackup({ client, key: 'k', log: () => {} }).restore(at('c.db')), 'restored');
}));

test('during an update the old server saves everything and stands still, so the new one starts from its last ball', () => inDir(async (at) => {
  const ears = {}, bus = { publish: async (ch, m) => { const l = ears[ch] ?? []; for (const f of l) setImmediate(f, m); return l.length; }, subscribe: async (ch, f) => { (ears[ch] ??= []).push(f); } };
  const client = fake(), { createApp } = await import('../src/app.js'), old = await createApp({ dbPath: at('a.db'), autosim: true, tickMs: 20, secret: 's', redisUrl: null, llm: null }), b1 = createBackup({ client, key: 'k', bus }); await b1.restore(at('a.db')); await old.listen(0); old.start(); await b1.handOver(old, 60_000);
  const sign = (email) => fetch(`http://127.0.0.1:${old.server.address().port}/api/auth/signup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'password-one', name: 'A' }) });
  await new Promise((r) => setTimeout(r, 300)); assert.equal((await sign('just@example.com')).status, 201); const b2 = createBackup({ client, key: 'k', bus }); assert.equal(await b2.restore(at('b.db')), 'restored');
  const s = new Store(at('b.db')), head = s.lastSeq('demo'); s.usePrivacy((await import('../src/privacy.js')).makePrivacy('s')); assert.ok(head > 3); assert.ok(s.userByEmail('just@example.com')); await new Promise((r) => setTimeout(r, 200)); assert.equal(old.store.lastSeq('demo'), head, 'no ball after the copy');
  const r = await sign('late@example.com'); assert.equal(r.status, 503); assert.equal((await r.json()).error.code, 'updating'); s.setMeta('mine', 1); assert.equal(await b1.save(old.store), false, 'it never writes over the new server\'s copy'); s.close(); await old.close();
}));

test('if the new server never takes over, the old one goes on by itself', () => inDir(async (at) => {
  const ears = {}, bus = { publish: async (ch, m) => { for (const f of ears[ch] ?? []) setImmediate(f, m); return (ears[ch] ?? []).length; }, subscribe: async (ch, f) => { (ears[ch] ??= []).push(f); } }, held = [];
  const client = fake(), s = new Store(at('a.db')), b = createBackup({ client, key: 'k', bus }); await b.restore(at('a.db')); await b.handOver({ store: s, hold: (v) => held.push(v) }, 100); await createBackup({ client, key: 'k', bus }).restore(at('b.db')); assert.deepEqual(held, [true]);
  await new Promise((r) => setTimeout(r, 200)); assert.deepEqual(held, [true, false]); assert.equal(await b.save(s), true); s.close();
}));
