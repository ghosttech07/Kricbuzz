import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { backfill } from '../src/simulator.js';
import { mulberry32, seriesOf } from '../src/game.js';

test('a long run keeps the newest balls and the last five matches of every series, and an old match still opens', async () => {
  const ctx = await createApp({ dbPath: ':memory:', autosim: false, secret: 's', redisUrl: null, llm: null, keepBalls: 1500 }); await ctx.listen(0); const get = async (p) => (await fetch(`http://127.0.0.1:${ctx.server.address().port}/api${p}`)).json();
  try {
    backfill(ctx.store, { matches: 160, rng: mulberry32(7) }); const before = await get('/matches/demo/results'), last = ctx.store.lastSeq('demo'), old = await get('/matches/demo/balls?match=1');
    const end = ctx.store.getState('demo').innings + 2; while (ctx.store.getState('demo').innings < end) ctx.sim.bowl(); await new Promise((r) => setTimeout(r, 50));
    const seqs = ctx.store.ballsSince('demo', 0).map((b) => b.seq); assert.ok(seqs.length <= 1500 && seqs.length > 1300, String(seqs.length)); assert.ok(seqs.every((s, i) => !i || s === seqs[i - 1] + 1), 'no gap for a fan who catches up'); assert.ok(seqs.at(-1) > last);
    const after = await get('/matches/demo/results'), played = {}; for (const r of before.results) (played[seriesOf(r.matchNo).slug] ??= []).push(r.matchNo);
    const { series } = await get('/series'); const had = {}; for (let no = 1; no <= 160; no++) had[seriesOf(no).slug] = (had[seriesOf(no).slug] ?? 0) + 1;
    for (const s of series) if (had[s.slug]) assert.ok(s.played >= Math.min(5, had[s.slug]), `${s.slug} ${s.played} of ${had[s.slug]}`); assert.equal(after.results[1].result, before.results[0].result);
    const one = seriesOf(1).slug, keptFirst = had[one] <= 5; if (keptFirst) assert.deepEqual((await get('/matches/demo/balls?match=1')).balls, old.balls); assert.ok(old.balls.length > 20);
    const kept = ctx.store.db.prepare('SELECT COUNT(*) n FROM kept_balls').get().n; assert.ok(kept > 0 && kept < 160 * 60);
  } finally { await ctx.close(); }
});

test('asking for one match gives that match only', async () => {
  const ctx = await createApp({ dbPath: ':memory:', autosim: false, secret: 's', redisUrl: null, llm: null }); await ctx.listen(0); const at = `http://127.0.0.1:${ctx.server.address().port}/api/matches/demo/balls?match=`;
  try { backfill(ctx.store, { matches: 3, rng: mulberry32(7) }); const { balls } = await (await fetch(`${at}2`)).json(); assert.deepEqual([...new Set(balls.map((b) => b.innings))], [3, 4]); for (const bad of ['0', 'x', '99']) assert.equal((await fetch(at + bad)).status, 400); } finally { await ctx.close(); }
});
