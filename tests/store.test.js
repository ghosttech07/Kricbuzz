import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../src/store.js';

test('upgrading from the two-team schedule clears old match data but keeps user accounts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kb-')), path = join(dir, 'db.sqlite');
  try {
    let s = new Store(path); s.ensureMatch('demo', 't'); s.createUser({ email: 'keep@test.dev', name: 'Keep', passHash: 'x' });
    s.db.exec("INSERT INTO balls VALUES('demo',1,1,0,1,1,1,0,NULL,1,0,NULL,'A','B',NULL,'Old Team',1,0,1,NULL,'c',1)");
    s.db.exec("DELETE FROM meta WHERE key='schedule'"); s.close(); // simulate a database written before the schedule existed
    s = new Store(path); s.ensureMatch('demo', 't');
    assert.equal(s.lastSeq('demo'), 0); assert.equal(s.getState('demo').innings, 1);
    assert.equal(s.userByEmail('keep@test.dev').name, 'Keep');
    assert.equal(s.getMeta('schedule'), 'v3'); s.close();
    s = new Store(path); s.ensureMatch('demo', 't'); s.db.exec("INSERT INTO balls VALUES('demo',1,1,0,1,1,1,0,NULL,1,0,NULL,'A','B',NULL,'New',1,0,1,NULL,'c',1)"); s.close();
    s = new Store(path); assert.equal(s.lastSeq('demo'), 1, 'a current database is left alone'); s.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
