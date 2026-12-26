// The database: every busy question has an index, big reads leave the main thread, and a fan's request can only touch that fan's rows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../src/store.js';
import { createPool } from '../src/pool.js';
import { createApp } from '../src/app.js';

const fan = (s, n) => s.createUser({ email: `${n}@x.dev`, name: n, passHash: 'p5:aa:bb' });
const plan = (s, sql) => s.db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all().map((r) => r.detail).join(' | ');

test('the questions asked most use an index, never the whole table', () => {
  const s = new Store(':memory:');
  assert.match(plan(s, "SELECT user_id, SUM(points) FROM predictions WHERE match_id='demo' GROUP BY user_id"), /COVERING INDEX/);
  for (const sql of ["SELECT id,n FROM searches WHERE kind='team' ORDER BY n DESC, id LIMIT 5", 'DELETE FROM otps WHERE expires<5', 'DELETE FROM hits WHERE at<5', 'SELECT COUNT(*) FROM users WHERE created_at>=5',
    "SELECT * FROM balls WHERE match_id='demo' AND seq>5 ORDER BY seq", 'SELECT endpoint FROM push_subs WHERE wk=1 AND sent_at<=5', 'SELECT endpoint FROM push_subs WHERE start=1 AND sent_at<=5']) {
    const p = plan(s, sql); assert.match(p, /SEARCH .* USING/, sql); assert.doesNotMatch(p, /TEMP B-TREE/, sql);
  }
  s.close();
});

test('row rules: a fan sees and changes only their own rows, whatever the code asks for', () => {
  const s = new Store(':memory:'); s.ensureMatch('demo', 'Demo'); const a = fan(s, 'asha'), b = fan(s, 'bina');
  s.asFan(a.id, () => { s.addChat('demo', a, 'hello'); s.createPrediction('demo', a.id, 1, 0, '0-3'); s.setPhoto(a.id, 'image/png', Buffer.from('x')); s.bookTickets({ userId: a.id, id: 'demo', matchNo: 1, stand: 'x', qty: 1, price: 1, seats: 9, ref: 'KB-1' }); });
  s.asFan(b.id, () => {
    assert.deepEqual(s.myTickets(a.id), []); assert.deepEqual(s.myPredictions('demo', a.id), []); assert.equal(s.photo(a.id), null);
    assert.throws(() => s.setPhoto(a.id, 'image/png', Buffer.from('y')), /row rule/);
    assert.throws(() => s.createPrediction('demo', a.id, 1, 1, '0-3'), /row rule/);
    assert.throws(() => s.addChat('demo', a, 'as asha'), /row rule/);
    assert.throws(() => s.deletePhoto(a.id), /row rule/);
    assert.throws(() => s.updateUser(a.id, { name: 'Taken', phone: null }), /row rule/);
    assert.throws(() => s.setPassword(a.id, 'x'), /row rule/);
    assert.throws(() => s.deleteUser(a.id), /row rule/);
  });
  s.asFan(a.id, () => { assert.equal(s.myTickets(a.id).length, 1); assert.equal(s.myPredictions('demo', a.id).length, 1); assert.ok(s.photo(a.id)); });
  s.close();
});

test('row rules: with nobody signed in, private rows are closed both ways', () => {
  const s = new Store(':memory:'); s.ensureMatch('demo', 'Demo'); const a = fan(s, 'asha');
  s.asFan(a.id, () => s.bookTickets({ userId: a.id, id: 'demo', matchNo: 1, stand: 'x', qty: 1, price: 1, seats: 9, ref: 'KB-1' }));
  assert.deepEqual(s.myTickets(a.id), []); assert.throws(() => s.addChat('demo', a, 'hi'), /row rule/);
  assert.throws(() => s.db.exec('DELETE FROM tickets'), /row rule/); assert.throws(() => s.db.exec("UPDATE tickets SET user_id=99"), /row rule/);
  s.asServer(() => assert.equal(s.myTickets(a.id).length, 1)); s.close();
});

test('row rules: two requests at once never swap places', async () => {
  const s = new Store(':memory:'); const a = fan(s, 'asha'), b = fan(s, 'bina');
  const one = (u, ref) => s.asFan(u.id, async () => { await new Promise((r) => setTimeout(r, 5)); s.bookTickets({ userId: u.id, id: 'demo', matchNo: 1, stand: 'x', qty: 1, price: 1, seats: 99, ref }); await new Promise((r) => setTimeout(r, 5)); return s.myTickets(u.id).map((t) => t.ref); });
  const got = await Promise.all([one(a, 'A1'), one(b, 'B1'), one(a, 'A2'), one(b, 'B2')]);
  assert.ok([got[0], got[2]].flat().every((r) => r[0] === 'A') && [got[1], got[3]].flat().every((r) => r[0] === 'B')); s.close();
});

test('the pool: read-only connections on their own threads, answering many at once', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kb-pool-')), file = join(dir, 'a.db'), s = new Store(file); s.ensureMatch('demo', 'Demo');
  s.db.exec("INSERT INTO balls WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<3000) SELECT 'demo',i,1,0,1,1,1,0,NULL,1,0,NULL,'A','B',NULL,'T',1,0,1,NULL,'c',1 FROM n");
  const pool = createPool(file, { size: 2 });
  try {
    const got = await Promise.all(Array.from({ length: 12 }, (_, i) => pool.balls('demo', i, 100000))), first = JSON.parse(Buffer.from(got[0]).toString());
    assert.equal(first.balls.length, 3000); assert.equal(first.lastSeq, 3000); assert.deepEqual(first.balls, JSON.parse(JSON.stringify(s.ballsSince('demo', 0))));
    assert.equal(JSON.parse(Buffer.from(got[11]).toString()).balls.length, 2989);
    const st = pool.status(); assert.equal(st.size, 2); assert.equal(st.done, 12); assert.equal(st.failed, 0);
    await assert.rejects(pool.run({ kind: 'write' }), /unknown/i);
  } finally { await pool.close(); s.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('a big download comes from the pool and is the same as before; without a file it still works', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kb-pool-'));
  for (const dbPath of [join(dir, 'b.db'), ':memory:']) {
    const ctx = await createApp({ dbPath, secret: 's', llm: null, autosim: false }); await ctx.listen(0, '127.0.0.1'); const L = `http://127.0.0.1:${ctx.server.address().port}`;
    try {
      ctx.store.db.exec("INSERT INTO balls WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<3000) SELECT 'demo',i,1,0,1,1,1,0,NULL,1,0,NULL,'A','B',NULL,'T',1,0,1,NULL,'c',1 FROM n");
      const r = await fetch(`${L}/api/matches/demo/balls?since=0`), b = await r.json(); assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /application\/json/); assert.equal(b.balls.length, 3000); assert.equal(b.lastSeq, 3000); assert.deepEqual(Object.keys(b), ['balls', 'lastSeq']);
      assert.equal(ctx.pool?.status().done ?? 0, dbPath === ':memory:' ? 0 : 1);
    } finally { await ctx.close(); }
  }
  rmSync(dir, { recursive: true, force: true });
});
