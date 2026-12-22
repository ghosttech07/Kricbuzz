import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { SERIES, seriesOf, FIXTURES, TEAMS } from '../src/game.js';
import { records } from '../src/stats.js';

test('each league is its own series; each international tour is its own two-team series', () => {
  const by = Object.fromEntries(SERIES.map((s) => [s.slug, s]));
  assert.deepEqual(by.ipl.teams.map((t) => t.short).sort(), ['CSK', 'DC', 'GT', 'KKR', 'LSG', 'MI', 'PBKS', 'RCB', 'RR', 'SRH']);
  assert.deepEqual([by.psl.teams.length, by['big-bash'].teams.length, by['u19-world-cup'].teams.length, by['domestic-t20'].teams.length], [8, 8, 16, 8]);
  assert.ok(by.ipl.hasTable && by.psl.hasTable && by['big-bash'].hasTable && by['u19-world-cup'].hasTable);
  assert.equal(by['india-v-australia'].hasTable, false); assert.equal(by['england-v-south-africa'].hasTable, false);
  for (let no = 1; no <= FIXTURES.length * 2; no++) assert.ok(seriesOf(no).teams.some((t) => t.slug === FIXTURES[(no - 1) % FIXTURES.length].teams[0].slug));
});

test('every squad has 11 players and no name is shared between teams', () => {
  assert.ok(TEAMS.every((t) => t.players.length === 11)); assert.equal(new Set(TEAMS.flatMap((t) => t.players)).size, TEAMS.length * 11);
});
test('records cover batting, bowling and team categories, with fair minimums', () => {
  const [a, b] = TEAMS[0].players, [c, d] = TEAMS[1].players;
  const bat = [{ name: a, innings: 1, runs: 104, balls: 40, fours: 9, sixes: 8, out: true }, { name: b, innings: 1, runs: 55, balls: 30, fours: 2, sixes: 4, out: false }, { name: a, innings: 3, runs: 60, balls: 30, fours: 5, sixes: 3, out: true }, { name: c, innings: 2, runs: 12, balls: 2, fours: 3, sixes: 0, out: false }];
  const bowl = [{ name: c, innings: 1, runs: 20, balls: 18, wickets: 5 }, { name: d, innings: 3, runs: 6, balls: 12, wickets: 2 }, { name: b, innings: 2, runs: 0, balls: 1, wickets: 1 }];
  const res = [{ matchNo: 1, teams: [{ name: TEAMS[0].name, runs: 180, wickets: 2, overs: '5.0' }, { name: TEAMS[1].name, runs: 90, wickets: 9, overs: '5.0' }] }];
  const r = Object.fromEntries(records(bat, bowl, res).map((x) => [x.key, x]));
  assert.deepEqual([r.runs.rows[0].name, r.runs.rows[0].value], [a, '164']);
  assert.deepEqual([r.highest.rows[0].name, r.highest.rows[0].value], [a, '104']);
  assert.equal(r.hundreds.rows[0].value, '1'); assert.deepEqual(r.fifties.rows.map((x) => [x.name, x.value]), [[a, '1'], [b, '1']]);
  assert.equal(r.fours.rows[0].value, '14'); assert.equal(r.sixes.rows[0].value, '11');
  assert.ok(!r.strikeRate.rows.some((x) => x.name === c), '2 balls is too few for a strike rate record');
  assert.equal(r.wickets.rows[0].name, c); assert.equal(r.bestBowling.rows[0].value, '5/20'); assert.equal(r.fiveWickets.rows[0].value, '1');
  assert.equal(r.economy.rows[0].name, d); assert.ok(!r.economy.rows.some((x) => x.name === b), 'one ball is not an economy record');
  assert.deepEqual([r.totals.rows[0].name, r.totals.rows[0].value], [TEAMS[0].name, '180/2']);
});

let ctx, base;
before(async () => { ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 9, oversPerInnings: 3, secret: 's' }); await ctx.listen(0); base = `http://127.0.0.1:${ctx.server.address().port}`;
  const adm = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'admin@krikbuzz.live', password: 'Admin@12345' }) }).then((x) => x.json());
  for (let i = 0; i < 4; i++) await fetch(base + '/api/matches/demo/simulate', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${adm.token}` }, body: JSON.stringify({ balls: 60 }) }); });
after(async () => { await ctx.close(); });
const get = async (p) => { const x = await fetch(base + p); return { status: x.status, body: await x.json() }; };

test('a series only counts its own matches, teams and players', async () => {
  const ipl = await get('/api/series/ipl'); assert.equal(ipl.status, 200);
  const teams = new Set(ipl.body.teams.map((t) => t.name));
  assert.ok(ipl.body.results.length > 0 && ipl.body.results.every((m) => m.teams.every((t) => teams.has(t.name))));
  assert.ok(ipl.body.table.length > 0 && ipl.body.table.every((x) => teams.has(x.team)));
  for (const cat of ipl.body.stats) for (const row of cat.rows) assert.ok(teams.has(cat.key === 'totals' ? row.name : row.team), `${cat.key}: ${row.name} is not an IPL side`);
});
test('a league table lists every team, including those yet to play', async () => {
  for (const slug of ['ipl', 'psl', 'big-bash', 'u19-world-cup']) {
    const { body } = await get(`/api/series/${slug}`);
    assert.equal(body.table.length, body.teams.length, slug);
  }
});
test('an international tour has a series score and no points table', async () => {
  const t = await get('/api/series/india-v-australia'); assert.equal(t.status, 200);
  assert.equal(t.body.table, null); assert.equal(t.body.score.length, 2); assert.equal(t.body.score.reduce((n, x) => n + x.won, 0) + t.body.tied, t.body.results.length);
  const list = await get('/api/series'); assert.equal(list.body.series.length, SERIES.length);
  assert.equal((await get('/api/series/nope')).status, 404);
});
test('the table shows each side\'s last five results, newest first, and the series counts its boundaries', async () => {
  const { body } = await get('/api/series/ipl');
  for (const row of body.table) {
    const expected = body.results.filter((m) => m.teams.some((t) => t.name === row.team)).slice(0, 5)
      .map((m) => { const i = m.teams.findIndex((t) => t.name === row.team), a = m.teams[i].runs, b = m.teams[1 - i].runs; return a > b ? 'W' : a < b ? 'L' : 'T'; });
    assert.deepEqual(row.form, expected);
  }
  assert.ok(body.boundaries.fours > 0 && body.boundaries.sixes >= 0);
});
