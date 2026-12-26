import test from 'node:test';
import assert from 'node:assert/strict';
import { calendar, seriesOn, SERIES, FIXTURES, registerSeasons, fixtureOf, seriesOf, seasonFixtures } from '../src/game.js';
import { syncSeasons } from '../src/seasons.js';
import { createApp } from '../src/app.js';
import { Store } from '../src/store.js';
import { backfill } from '../src/simulator.js';
import { mulberry32 } from '../src/game.js';

const DAY = 86400000, at = (s) => Date.parse(`${s}T12:00:00Z`);

test('a year lists every series once, in date order', () => {
  const y = calendar(2026);
  assert.deepEqual(y.map((x) => x.slug).sort(), SERIES.map((s) => s.slug).sort());
  for (let i = 1; i < y.length; i++) assert.ok(y[i].start >= y[i - 1].start);
  for (const x of y) { assert.ok(x.end > x.start, x.slug); assert.equal(new Date(x.start).getUTCFullYear(), 2026); }
  assert.equal(new Date(y.find((x) => x.slug === 'big-bash').end).getUTCFullYear(), 2027); // a summer league runs over new year
});

test('something is always on, never more than five series at once, and no national side is in two places', () => {
  for (let d = at('2026-01-01'); d < at('2029-01-01'); d += DAY) {
    const on = seriesOn(d), day = new Date(d).toISOString().slice(0, 10);
    assert.ok(on.length >= 1 && on.length <= 5, `${day}: ${on.length}`);
    const sides = on.map((x) => SERIES.find((s) => s.slug === x.slug)).filter((s) => !s.hasTable).flatMap((s) => s.teams.map((t) => t.slug));
    assert.equal(new Set(sides).size, sides.length, `${day}: ${sides}`);
  }
});

test('in late December the Big Bash, the domestic cup and a women\'s tour are on, and the IPL is not', () => {
  assert.deepEqual(seriesOn(at('2026-12-23')).map((x) => x.slug).sort(), ['big-bash', 'domestic-t20', 'india-women-v-australia-women']);
  assert.ok(seriesOn(at('2027-01-10')).some((x) => x.slug === 'big-bash')); // still last year's edition
  assert.ok(seriesOn(at('2027-05-31')).some((x) => x.slug === 'ipl')); // the last day counts
});

test('matches before a season change keep the teams they were played with', () => {
  const old = [1, 50, 93].map((n) => fixtureOf(n));
  try {
    registerSeasons([{ from: 1, slugs: null }, { from: 100, slugs: ['big-bash', 'domestic-t20'] }]);
    assert.deepEqual([1, 50, 93].map((n) => fixtureOf(n)), old);
    for (let n = 100; n < 160; n++) assert.ok(['big-bash', 'domestic-t20'].includes(seriesOf(n).slug));
    assert.equal(new Set([100, 101, 102, 103].map((n) => seriesOf(n).slug)).size, 2); // they take turns
  } finally { registerSeasons(null); }
  assert.equal(fixtureOf(93), FIXTURES[0]);
});

const slugs = (t) => seriesOn(at(t)).map((x) => x.slug).sort();
test('a new install has history for every series, then plays only what is on', () => {
  const store = new Store(':memory:');
  try {
    const list = syncSeasons(store, at('2026-12-23'));
    assert.equal(list.length, 2); assert.equal(list[0].from, 1); assert.equal(list[1].from, seasonFixtures(list[0].slugs).length + 1);
    assert.deepEqual([...list[1].slugs].sort(), slugs('2026-12-23'));
    assert.equal(new Set(Array.from({ length: list[1].from - 1 }, (_, i) => seriesOf(i + 1).slug)).size, SERIES.length);
    assert.deepEqual(syncSeasons(store, at('2026-12-24')), list); // nothing changed, nothing added
  } finally { registerSeasons(null); store.close(); }
});

test('an existing database keeps its past, and a match people have booked keeps its teams', () => {
  const store = new Store(':memory:');
  try {
    backfill(store, { matches: 3, rng: mulberry32(1) });
    const cur = Math.ceil(store.getState('demo').innings / 2), u = store.createUser({ email: 'a@b.co', name: 'A', passHash: 'x' });
    store.asFan(u.id, () => store.bookTickets({ userId: u.id, id: 'demo', matchNo: cur + 4, stand: 'general', qty: 1, price: 18, seats: 100, ref: 'KB-1' }));
    const list = syncSeasons(store, at('2026-12-23'));
    assert.deepEqual(list.map((x) => [x.from, x.slugs === null]), [[1, true], [cur + 5, false]]);
    const next = syncSeasons(store, at('2027-03-25')); // spring: a new set of series, after everything that can be booked
    assert.equal(next.length, 3); assert.ok(next[2].from > cur + 20); assert.ok(next[2].slugs.includes('ipl'));
  } finally { registerSeasons(null); store.close(); }
});

test('the match and results answers tell the browser which series each match belongs to', async () => {
  const ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 3, secret: 's', calendar: () => at('2026-12-23') });
  await ctx.listen(0);
  try {
    const base = `http://127.0.0.1:${ctx.server.address().port}/api/matches/demo`;
    for (const p of ['', '/results']) { const b = await (await fetch(base + p)).json(); assert.equal(b.seasons.length, 2); }
  } finally { registerSeasons(null); await ctx.close(); }
});

test('the women\'s sides have their own series, and never play in a men\'s one', () => {
  const w = SERIES.filter((s) => s.women); assert.ok(w.length >= 8); assert.ok(w.some((s) => s.hasTable));
  for (const s of SERIES) assert.equal(new Set(s.teams.map((t) => t.women)).size, 1, s.name);
});
