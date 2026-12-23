import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { TEST_SERIES, testCalendar, seriesOn, SERIES } from '../src/game.js';
import { testAt, testEdition } from '../src/testcricket.js';
import { createApp } from '../src/app.js';
const DAY = 86400000, utc = (s) => Date.parse(`${s}Z`);

test('there is an Ashes of five Tests, and no national side has a Test on the same day as a T20 series', () => {
  assert.deepEqual([TEST_SERIES[0].name, TEST_SERIES[0].starts.length], ['The Ashes', 5]);
  for (let d = utc('2026-01-01T12:00'); d < utc('2028-02-01T12:00'); d += DAY) {
    const day = new Date(d).toISOString().slice(0, 10), t20 = seriesOn(d).map((x) => SERIES.find((s) => s.slug === x.slug)).filter((s) => !s.hasTable).flatMap((s) => s.teams.map((t) => t.slug));
    const tests = [2025, 2026, 2027, 2028].flatMap(testCalendar).filter((x) => x.start <= d && d <= x.end).flatMap((x) => [x.home, x.away]);
    assert.equal(new Set([...t20, ...tests]).size, t20.length + tests.length, `${day}: ${t20} ${tests}`);
  }
});

test('a Test is the same for everyone, moves forward with the clock, and never changes what has happened', () => {
  const id = 'the-ashes-2026-5', t0 = utc('2026-12-26T00:00'); let last = -1;
  assert.equal(testAt(id, t0 - 1).state, 'soon'); assert.equal(testAt(id, t0 - 1).innings.length, 0);
  for (let h = 5; h < 24 * 5; h += 7) { const m = testAt(id, t0 + h * 3600000), runs = m.innings.reduce((n, i) => n + i.total.runs, 0); assert.ok(runs >= last); last = runs; }
  assert.deepEqual(testAt(id, t0 + 6 * DAY), testAt(id, t0 + 60 * DAY)); assert.equal(testAt(id, t0 + 6 * DAY).state, 'done');
  assert.match(testAt(id, t0 + 20 * 3600000).day, /^Stumps, day 1$/); assert.match(testAt(id, t0 + DAY + 10 * 3600000).day, /^Day 2$/);
});

test('every finished Test adds up, and its result matches its scores', () => {
  const kinds = new Set();
  for (const y of [2024, 2025, 2026]) for (const s of TEST_SERIES) for (let n = 1; n <= s.starts.length; n++) {
    const m = testAt(`${s.slug}-${y}-${n}`, utc('2028-01-01T00:00')), tot = new Map(m.teams.map((t) => [t.name, 0]));
    assert.ok(m.innings.length >= 2 && m.innings.length <= 4); let balls = 0;
    for (const i of m.innings) {
      tot.set(i.battingTeam, tot.get(i.battingTeam) + i.total.runs); balls += i.total.balls;
      assert.equal(i.batting.reduce((a, b) => a + b.runs, 0) + i.extras.total, i.total.runs); assert.equal(i.batting.filter((b) => b.out).length, i.total.wickets);
      assert.equal(i.bowling.reduce((a, b) => a + b.wickets, 0), i.total.wickets); assert.equal(i.fallOfWickets.length, i.total.wickets); assert.equal(i.batting.length + i.yetToBat.length, 11); assert.ok(i.total.wickets <= 10);
      assert.ok(i.batting.filter((b) => b.out).every((b) => /^(c & b|c .+ b|lbw b|b) /.test(b.how)));
    }
    assert.ok(balls <= 2700, 'five days of 90 overs');
    const [a, b] = m.teams, A = tot.get(a.name), B = tot.get(b.name);
    if (/drawn/.test(m.line)) { kinds.add('draw'); assert.equal(m.winner, null); } else if (/tied/.test(m.line)) assert.equal(A, B); else { kinds.add(/innings/.test(m.line) ? 'innings' : /run/.test(m.line) ? 'runs' : 'wickets'); assert.equal(m.winner, A > B ? a.name : b.name); assert.ok(m.line.startsWith(m.winner)); }
  }
  assert.ok(kinds.size >= 2, [...kinds].join());
});

test('a series counts its finished Tests, and never has a points table', () => {
  const e = testEdition('the-ashes', 2026, utc('2026-12-24T12:00'));
  assert.equal(e.matches.length, 5); assert.deepEqual(e.matches.map((m) => m.state), ['done', 'done', 'done', 'done', 'soon']);
  assert.equal(e.tour.played, 4); assert.equal(e.tour.won[0] + e.tour.won[1] + e.matches.filter((m) => m.state === 'done' && !m.winner).length, 4); assert.equal(e.table, undefined);
});

let app, base;
before(async () => { app = await createApp({ dbPath: ':memory:', autosim: false, secret: 's', calendar: () => utc('2026-12-24T12:00') }); await app.listen(0); base = `http://127.0.0.1:${app.server.address().port}`; });
after(() => app.close());
const get = async (p) => { const r = await fetch(base + p); return { status: r.status, body: await r.json() }; };

test('GET /api/tests lists each series now, with a Test in play; one Test opens with its innings', async () => {
  const { body } = await get('/api/tests'); assert.deepEqual(body.series.map((s) => s.slug).sort(), TEST_SERIES.map((s) => s.slug).sort());
  const live = body.series.flatMap((s) => s.matches).find((m) => m.state === 'live'); assert.ok(live); assert.equal(live.innings, undefined);
  const one = await get(`/api/tests/${live.id}`); assert.equal(one.status, 200); assert.ok(one.body.innings.length >= 1); assert.equal((await get('/api/tests/the-ashes/2025')).body.matches.length, 5);
  for (const bad of ['nope', 'the-ashes-2026-9', 'the-ashes-1800-1', 'the-ashes-99999-1', 'the-ashes/1800', 'x/2026']) assert.equal((await get(`/api/tests/${bad}`)).status, 404, bad);
});

test('a league has this season\'s table and three earlier ones; a tour between two countries has none', async () => {
  const { body } = await get('/api/series/big-bash/table');
  assert.equal(body.season, '2026/27'); assert.equal(body.table.length, 8); assert.deepEqual(body.past.map((x) => x.season), ['2025/26', '2024/25', '2023/24']);
  for (const x of body.past) { assert.equal(x.table.length, 8); assert.equal(x.table.reduce((n, r) => n + r.won - r.lost, 0), 0); assert.ok(x.table.every((r) => r.played === 4 && r.form.length)); assert.ok(x.table[0].points >= x.table[7].points); }
  assert.deepEqual((await get('/api/series/big-bash/table')).body.past, body.past); assert.notDeepEqual(body.past[0].table, body.past[1].table);
  assert.equal((await get('/api/series/ipl/table')).body.season, '2026'); assert.equal((await get('/api/series/u19-world-cup/table')).body.past[0].table.length, 16);
  for (const s of ['india-v-australia', 'nope']) assert.equal((await get(`/api/series/${s}/table`)).status, 404);
});

test('the points table tab shows only in league matches, and Tests have their own pages', async () => {
  const { readFileSync } = await import('node:fs'), src = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  for (const name of ['TABS', 'PAST_TABS', 'EVENT_TABS']) assert.match(src.match(new RegExp(`const ${name} = \\[(.*?)\\]`))[1], /'table'/);
  assert.match(src, /table: 'Points table'/); assert.match(src, /filter\(\(t\) => t !== 'table' \|\| inLeague\(\)\)/); assert.match(src, /testView\(/); assert.match(src, /'Other seasons'/);
});
