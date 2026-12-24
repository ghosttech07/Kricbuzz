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
  addFan(s, 'new@example.com'); assert.equal(await b.tick(s), false, 'three minutes apart at least'); t += 120_000; assert.equal(await b.tick(s), true);
  t += 600_000; assert.equal(await b.tick(s), true); s.close();
}));

test('the copy stays under the store\'s 10 MB request limit: old balls go first, then photos, and never an account', () => inDir(async (at) => {
  const client = fake(), a = new Store(at('a.db')); addFan(a, 'asha@example.com'); a.ensureMatch('demo', 'Demo'); a.db.exec('PRAGMA synchronous=OFF');
  const add = a.db.prepare("INSERT INTO meta(key,value) VALUES(?,?)"); add.run('state:x', '{}');
  const sim = new (await import('../src/simulator.js')).Simulator({ store: a, rng: Math.random, owner: 'x' }); for (let i = 0; i < 400; i++) sim.bowl();
  const all = a.lastSeq('demo'); a.setPhoto(1, 'image/png', Buffer.from(Array.from({ length: 60000 }, () => Math.random() * 256)));
  const b = createBackup({ client, key: 'k', keepBalls: 150, max: 70_000, log: () => {} }); await b.restore(at('a.db')); assert.equal(await b.save(a), true);
  assert.equal(a.ballsSince('demo', 0).length, all, 'the running app keeps everything'); assert.ok(a.photo(1)); a.close();
  await createBackup({ client, key: 'k' }).restore(at('b.db')); const s = new Store(at('b.db')); const kept = s.ballsSince('demo', 0);
  assert.ok(s.userByEmail('asha@example.com')); assert.equal(s.photo(1), null); assert.equal(s.lastSeq('demo'), all); assert.ok(kept.length <= 150 && kept.length > 50); assert.equal(kept[0].innings % 2, 1, 'starts with a whole match');
  s.close();
}));

test('a busy hour does not use up the store\'s monthly traffic', () => inDir(async (at) => {
  let t = 0; const client = fake(), s = new Store(at('a.db')), b = createBackup({ client, key: 'k', now: () => t }); s.db.exec('PRAGMA synchronous=OFF'); await b.restore(at('a.db')); let n = 0;
  for (let i = 0; i < 60; i++) { addFan(s, `f${i}@example.com`); if (await b.tick(s)) n++; t += 60_000; } assert.ok(n >= 15 && n <= 21, String(n)); s.close();
}));

test('the live match goes on while a copy is being packed', () => inDir(async (at) => {
  const client = fake(), s = new Store(at('a.db')); addFan(s, 'asha@example.com'); const b = createBackup({ client, key: 'k' }); await b.restore(at('a.db'));
  let turns = 0, on = false; const copyTo = s.copyTo.bind(s); s.copyTo = (f) => { copyTo(f); on = true; }; const turn = () => { if (on) turns++; if (turns >= 0) t = setImmediate(turn); }; let t = setImmediate(turn);
  const set = client.set; let during = 0; client.set = async (k, v) => { during = turns; on = false; return set(k, v); }; assert.equal(await b.save(s), true); clearImmediate(t); s.close();
  assert.ok(during > 5, `the server took ${during} turns while it was packed`);
}));
