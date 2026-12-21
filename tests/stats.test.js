import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { TEAMS, FIXTURES, lineup } from '../src/game.js';
import { standings, leaders, playerProfile, teamProfile } from '../src/stats.js';

const r = (no, comp, a, b, ra, wa, rb, wb) => ({ matchNo: no, competition: comp, teams: [{ name: a, runs: ra, wickets: wa, overs: '5.0' }, { name: b, runs: rb, wickets: wb, overs: '5.0' }] });

test('lineup gives every team a captain, a keeper and bowlers', () => {
  for (const t of TEAMS) {
    const l = lineup(t);
    assert.equal(l.length, 11); assert.equal(l.filter((x) => x.captain).length, 1); assert.equal(l.filter((x) => x.keeper).length, 1);
    assert.ok(l.slice(6).every((x) => /bowler|Spinner/.test(x.role)), 'positions 7-11 are the bowlers the engine uses');
    assert.deepEqual(l.map((x) => x.name), t.players);
  }
});

test('points table: 2 for a win, 1 for a tie, ranked by points then net run rate', () => {
  const rows = standings([r(1, 'IPL', 'A', 'B', 60, 2, 50, 3), r(2, 'IPL', 'A', 'C', 40, 5, 41, 4), r(3, 'IPL', 'B', 'C', 45, 4, 45, 4), r(4, 'PSL', 'X', 'Y', 30, 1, 20, 1)], 5);
  const ipl = rows.find((t) => t.competition === 'IPL').rows;
  assert.deepEqual(ipl.map((x) => [x.team, x.played, x.won, x.lost, x.tied, x.points]), [['C', 2, 1, 0, 1, 3], ['A', 2, 1, 1, 0, 2], ['B', 2, 0, 1, 1, 1]]);
  assert.ok(ipl[0].nrr > ipl[1].nrr || ipl[0].points > ipl[1].points);
  assert.ok(rows.find((t) => t.competition === 'PSL').rows[0].team === 'X');
});

test('leaders rank batters by runs and bowlers by wickets', () => {
  const bat = [{ name: 'P1', innings: 1, runs: 30, balls: 15, fours: 2, sixes: 2, out: 1 }, { name: 'P1', innings: 2, runs: 10, balls: 8, fours: 1, sixes: 0, out: 0 }, { name: 'P2', innings: 1, runs: 35, balls: 20, fours: 3, sixes: 1, out: 1 }];
  const bowl = [{ name: 'B1', innings: 1, runs: 20, balls: 12, wickets: 1 }, { name: 'B2', innings: 1, runs: 30, balls: 12, wickets: 3 }];
  const l = leaders(bat, bowl);
  assert.deepEqual(l.batters.map((x) => x.name), ['P1', 'P2']); assert.equal(l.batters[0].runs, 40); assert.equal(l.batters[0].best, 30); assert.equal(l.batters[0].innings, 2);
  assert.equal(l.batters[0].strikeRate, 173.91); assert.equal(l.bowlers[0].name, 'B2'); assert.equal(l.bowlers[0].economy, 15); assert.equal(l.sixes[0].name, 'P1');
});

test('player profile carries the team, role and totals; unknown players are null', () => {
  const t = TEAMS[0], name = t.players[0];
  const p = playerProfile(name, [{ name, innings: 1, runs: 12, balls: 6, fours: 1, sixes: 1, out: 1 }], []);
  assert.equal(p.team, t.name); assert.equal(p.role, lineup(t)[0].role); assert.equal(p.batting.runs, 12); assert.equal(p.bowling.wickets, 0);
  assert.equal(playerProfile('Nobody Real', [], []), null);
});

test('team profile: record, form and head to head from results', () => {
  const t = TEAMS[0], o = TEAMS[1];
  const res = [r(3, 'x', t.name, o.name, 50, 2, 40, 3), r(2, 'x', o.name, t.name, 50, 2, 40, 3), r(1, 'x', t.name, TEAMS[2].name, 30, 5, 31, 4)];
  const p = teamProfile(t.slug, res);
  assert.equal(p.team.name, t.name); assert.deepEqual(p.record, { played: 3, won: 1, lost: 2, tied: 0 }); assert.deepEqual(p.form, ['W', 'L', 'L']);
  assert.equal(p.squad.length, 11); assert.equal(p.headToHead.find((h) => h.opponent === o.name).played, 2);
  assert.equal(teamProfile('nope', res), null);
});

let ctx, base;
before(async () => { ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 5, oversPerInnings: 3, secret: 's' }); await ctx.listen(0); base = `http://127.0.0.1:${ctx.server.address().port}`;
  const adm = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'admin@krikbuzz.live', password: 'Admin@12345' }) }).then((x) => x.json());
  for (let i = 0; i < 3; i++) await fetch(base + '/api/matches/demo/simulate', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${adm.token}` }, body: JSON.stringify({ balls: 60 }) }); });
after(async () => { await ctx.close(); });
const get = async (p) => { const x = await fetch(base + p); return { status: x.status, body: await x.json() }; };

test('GET /api/stats/leaders, /api/stats/table', async () => {
  const l = await get('/api/stats/leaders'); assert.equal(l.status, 200); assert.ok(l.body.batters.length > 0 && l.body.bowlers.length > 0);
  assert.ok(l.body.batters[0].runs >= l.body.batters.at(-1).runs);
  const t = await get('/api/stats/table'); assert.equal(t.status, 200); assert.ok(t.body.tables.length > 0); assert.ok(t.body.tables[0].rows[0].points >= 0);
});
test('GET /api/teams/:slug and /api/players/:name', async () => {
  const slug = FIXTURES[0].teams[0].slug, tm = await get(`/api/teams/${slug}`);
  assert.equal(tm.status, 200); assert.equal(tm.body.squad.length, 11); assert.ok(Array.isArray(tm.body.recent));
  assert.equal((await get('/api/teams/nope')).status, 404);
  const name = FIXTURES[0].teams[0].players[0], pl = await get(`/api/players/${encodeURIComponent(name)}`);
  assert.equal(pl.status, 200); assert.equal(pl.body.name, name); assert.ok(pl.body.batting);
  assert.equal((await get('/api/players/Nobody%20Real')).status, 404);
});
test('venue response includes a head to head, and the match view has a schedule', async () => {
  const v = await get('/api/matches/demo/events/1/venue'); assert.equal(v.body.headToHead.played, 10);
  assert.equal(v.body.headToHead.wins.reduce((s, w) => s + w.n, 0) + v.body.headToHead.ties, 10);
  const m = await get('/api/matches/demo'); assert.ok(m.body.schedule.msPerBall > 0 && m.body.schedule.ballsPerMatch === 36 && m.body.schedule.ballsLeft >= 0);
});
