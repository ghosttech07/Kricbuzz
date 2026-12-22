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
  addFan(s, 'new@example.com'); assert.equal(await b.tick(s), true);
  t += 600_000; assert.equal(await b.tick(s), true); s.close();
}));
