import test from 'node:test';
import assert from 'node:assert/strict';
import { bucketOf, pointsFor, scoreboard, oversStr, runRate, newInnings, nextDelivery, nextOver, statsOf, mulberry32, battingTeam, bowlingTeam, FIXTURES, fixtureOf, coinToss, tossText, registerToss, registerBattingFirst, resetTosses, STANDS } from '../src/game.js';

const b = (o) => ({ runs: 0, extras: 0, total: 0, legal: true, wicket: false, extraType: null, batter: 'A', bowler: 'X', dismissed: null, ...o });

test('bucketOf maps over runs to 0-5, 6-10, 11+', () => {
  assert.equal(bucketOf(0), '0-5'); assert.equal(bucketOf(5), '0-5');
  assert.equal(bucketOf(6), '6-10'); assert.equal(bucketOf(10), '6-10');
  assert.equal(bucketOf(11), '11+'); assert.equal(bucketOf(30), '11+');
});

test('pointsFor gives 10 exact, 3 adjacent, 0 otherwise', () => {
  assert.equal(pointsFor('6-10', '6-10'), 10);
  assert.equal(pointsFor('0-5', '6-10'), 3);
  assert.equal(pointsFor('11+', '6-10'), 3);
  assert.equal(pointsFor('0-5', '11+'), 0);
});

test('overs count legal balls only; wides and no-balls do not advance the over', () => {
  const balls = [b({ total: 1, runs: 1 }), b({ legal: false, extras: 1, total: 1, extraType: 'wd' }), b({ legal: false, extras: 1, runs: 4, total: 5, extraType: 'nb' }), b({ wicket: true })];
  assert.deepEqual(scoreboard(balls), { runs: 7, wickets: 1, legalBalls: 2, overs: '0.2', runRate: 21 });
});

test('oversStr and runRate formatting', () => {
  assert.equal(oversStr(0), '0.0'); assert.equal(oversStr(11), '1.5'); assert.equal(oversStr(12), '2.0');
  assert.equal(runRate(0, 0), 0); assert.equal(runRate(10, 7), 8.57);
});

test('delivery generation is deterministic and keeps score state consistent with balls', () => {
  const rng = mulberry32(42);
  let st = newInnings(1); const balls = [];
  for (let i = 0; i < 200; i++) { const r = nextDelivery(st, rng, 5); balls.push(r.ball); st = r.state; if (r.ended) break; }
  const s = scoreboard(balls);
  assert.equal(s.runs, st.runs); assert.equal(s.wickets, st.wickets); assert.equal(s.legalBalls, st.legal);
  assert.ok(st.legal <= 30);
  assert.equal(nextDelivery(newInnings(1), mulberry32(42), 5).ball.total, balls[0].total);
});

test('innings ends at the overs limit', () => {
  let st = newInnings(1), ended = false; const rng = mulberry32(7);
  for (let i = 0; i < 500 && !ended; i++) ({ state: st, ended } = nextDelivery(st, rng, 2));
  assert.ok(ended); assert.ok(st.legal <= 12);
});

test('2nd innings ends as soon as the target is reached', () => {
  let hit;
  for (let i = 1; i < 200 && !hit; i++) { const r = nextDelivery(newInnings(2, 1), mulberry32(i), 5); if (r.ball.total >= 1) hit = r; }
  assert.equal(hit.ended, true);
});

test('overDone is true on a legal 6th ball but never on a wide/no-ball', () => {
  const st = { ...newInnings(1), legal: 5 };
  let sawDone = false, sawExtra = false;
  for (let i = 1; i < 400; i++) {
    const r = nextDelivery(st, mulberry32(i), 5);
    if (r.ball.legal) { assert.equal(r.overDone, true); sawDone = true; }
    else { assert.equal(r.overDone, false); sawExtra = true; }
  }
  assert.ok(sawDone && sawExtra);
});

test('nextOver is the first unstarted over, null when innings is complete', () => {
  assert.equal(nextOver({ legal: 0 }, 5), 0);
  assert.equal(nextOver({ legal: 3 }, 5), 1);
  assert.equal(nextOver({ legal: 6 }, 5), 1);
  assert.equal(nextOver({ legal: 29 }, 5), null);
  assert.equal(nextOver({ legal: 30 }, 5), null);
});

test('statsOf aggregates batters and bowlers; wides are not balls faced', () => {
  const s = statsOf([b({ runs: 4, total: 4 }), b({ runs: 6, total: 6 }), b({ legal: false, extras: 1, total: 1, extraType: 'wd' }), b({ wicket: true, dismissed: 'A' })]);
  assert.equal(s.batters[0].runs, 10); assert.equal(s.batters[0].balls, 3);
  assert.equal(s.batters[0].fours, 1); assert.equal(s.batters[0].sixes, 1); assert.equal(s.batters[0].out, true);
  assert.equal(s.bowlers[0].wickets, 1); assert.equal(s.bowlers[0].runs, 11); assert.equal(s.bowlers[0].legalBalls, 3);
  assert.equal(s.wides, 1); assert.equal(s.extras, 1);
});

test('within a match the two sides swap batting and bowling', () => {
  assert.notEqual(battingTeam(1).name, battingTeam(2).name);
  assert.equal(battingTeam(1).name, bowlingTeam(1).name === battingTeam(2).name ? battingTeam(1).name : null);
  assert.equal(bowlingTeam(1).name, battingTeam(2).name); assert.equal(bowlingTeam(2).name, battingTeam(1).name);
});

import { buildScorecard, TEAMS } from '../src/game.js';

test('buildScorecard: batting card, bowling figures, extras, fall of wickets, yet to bat', () => {
  const [A, B, C] = TEAMS[0].players, X = TEAMS[1].players[6];
  const mk = (o) => ({ innings: 1, over: 0, legal: true, runs: 0, extras: 0, extraType: null, total: 0, wicket: false, wicketType: null, dismissed: null, bowler: X, ...o });
  const balls = [
    mk({ ball: 1, batter: A, runs: 4, total: 4 }),
    mk({ ball: 2, batter: A, legal: false, extras: 1, extraType: 'wd', total: 1 }),
    mk({ ball: 2, batter: A, wicket: true, wicketType: 'bowled', dismissed: A }),
    mk({ ball: 3, batter: B, runs: 1, total: 1 }),
  ];
  const sc = buildScorecard(balls, 1, { striker: B, nonStriker: C });
  assert.deepEqual(sc.batting.map((b) => b.name), [A, B, C]);
  const a = sc.batting[0];
  assert.equal(a.runs, 4); assert.equal(a.balls, 2); assert.equal(a.fours, 1); assert.equal(a.strikeRate, 200);
  assert.equal(a.out, true); assert.equal(a.how, `b ${X}`);
  assert.equal(sc.batting[1].onStrike, true); assert.equal(sc.batting[1].out, false); assert.equal(sc.batting[2].balls, 0);
  assert.equal(sc.yetToBat.length, 8); assert.ok(!sc.yetToBat.includes(C));
  assert.deepEqual(sc.bowling[0], { name: X, overs: '0.3', legalBalls: 3, runs: 6, wickets: 1, economy: 12 });
  assert.deepEqual(sc.extras, { wides: 1, noBalls: 0, total: 1 });
  assert.deepEqual(sc.fallOfWickets, [{ wicket: 1, runs: 5, batter: A, over: '0.2' }]);
  assert.equal(sc.total.runs, 6); assert.equal(sc.total.wickets, 1); assert.equal(sc.battingTeam, TEAMS[0].name);
});

test('buildScorecard on an empty innings lists only the openers at the crease', () => {
  const sc = buildScorecard([], 1, { striker: TEAMS[0].players[0], nonStriker: TEAMS[0].players[1] });
  assert.equal(sc.batting.length, 2); assert.equal(sc.bowling.length, 0); assert.equal(sc.yetToBat.length, 9);
});

import { creaseOf } from '../src/game.js';

test('creaseOf replays strike rotation exactly like the simulator, incl. wickets and over ends', () => {
  const rng = mulberry32(11); let st = newInnings(1); const balls = []; const p = battingTeam(1).players;
  for (let i = 0; i < 120; i++) {
    const r = nextDelivery(st, rng, 20); balls.push(r.ball); st = r.state;
    const c = creaseOf(balls, 1);
    assert.equal(c.striker, p[st.striker], `striker after ball ${i + 1}`); assert.equal(c.nonStriker, p[st.nonStriker], `non-striker after ball ${i + 1}`);
    if (r.ended) break;
  }
});
test('creaseOf on an empty innings is the opening pair', () => {
  const p = battingTeam(2).players; assert.deepEqual(creaseOf([], 2), { striker: p[0], nonStriker: p[1] });
});

test('every team has its own logo file served from /public', async () => {
  const { TEAMS } = await import('../src/game.js');
  const { readFileSync } = await import('node:fs');
  assert.equal(new Set(TEAMS.map((t) => t.logo)).size, TEAMS.length, 'logo paths differ per team');
  const svgs = TEAMS.map((t) => {
    assert.match(t.logo, /^\/teams\/[a-z0-9-]+\.svg$/);
    const svg = readFileSync(new URL(`../public${t.logo}`, import.meta.url), 'utf8');
    assert.match(svg, /^<svg[^>]+viewBox=/); assert.ok(svg.includes(t.crest.c1), 'uses the team colour');
    return svg;
  });
  assert.equal(new Set(svgs).size, TEAMS.length, 'every crest is drawn differently');
});

test('coinToss picks a winner from the two sides and a decision, using only the rng', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    const t = coinToss(mulberry32(seed), 1);
    assert.ok(fixtureOf(1).teams.some((x) => x.name === t.winner)); assert.ok(['bat', 'bowl'].includes(t.decision)); seen.add(`${t.winner}/${t.decision}`);
  }
  assert.equal(seen.size, 4, 'both teams can win and both decisions occur');
  assert.deepEqual(coinToss(mulberry32(5), 1), coinToss(mulberry32(5), 1));
  assert.equal(tossText({ winner: 'India', decision: 'bowl' }), 'India won the toss and chose to bowl first');
});

test('the toss decides who bats first; with no toss the schedule order is the fallback', () => {
  resetTosses();
  const [a, b] = fixtureOf(500).teams, n = 500 * 2 - 1;
  assert.equal(battingTeam(n).name, a.name); // fallback
  registerToss(500, { winner: a.name, decision: 'bowl' });
  assert.equal(battingTeam(n).name, b.name); assert.equal(bowlingTeam(n).name, a.name);
  assert.equal(battingTeam(n + 1).name, a.name, 'second innings is the other side');
  registerToss(500, { winner: b.name, decision: 'bat' });
  assert.equal(battingTeam(n).name, b.name);
  registerToss(500, { winner: b.name, decision: 'bowl' });
  assert.equal(battingTeam(n).name, a.name);
  resetTosses(); registerBattingFirst(501, fixtureOf(501).teams[1].name); // learned from a ball
  assert.equal(battingTeam(501 * 2 - 1).name, fixtureOf(501).teams[1].name);
  resetTosses();
});

test('every fixture has a venue with a stadium, city, country and capacity', () => {
  const names = new Set();
  for (const f of FIXTURES) {
    const v = f.venue; assert.ok(v, f.competition);
    for (const k of ['name', 'city', 'country', 'pitch']) assert.ok(typeof v[k] === 'string' && v[k].length > 2, k);
    assert.ok(Number.isInteger(v.capacity) && v.capacity >= 5000); names.add(v.name);
  }
  assert.ok(names.size >= 10, 'matches are spread over many grounds');
  assert.ok(FIXTURES.filter((f) => f.competition === 'PSL').every((f) => f.venue.country === 'Pakistan'), 'a league is played in its own country');
  assert.ok(FIXTURES.filter((f) => f.competition === 'IPL').every((f) => f.venue.country === 'India'));
  assert.equal(fixtureOf(FIXTURES.length + 1).venue.name, fixtureOf(1).venue.name, 'the schedule loops, so do the venues');
});

test('stands: ids unique, prices positive, shares of the ground add up to at most 1', () => {
  assert.equal(new Set(STANDS.map((s) => s.id)).size, STANDS.length);
  assert.ok(STANDS.every((s) => s.price > 0 && s.share > 0));
  assert.ok(STANDS.reduce((a, s) => a + s.share, 0) <= 1);
});

test('within a league no two teams share an emblem, and the initials on every logo are readable', async () => {
  const { SERIES, TEAMS } = await import('../src/game.js'); const { readFileSync } = await import('node:fs');
  for (const s of SERIES) {
    const teams = s.teams.map((t) => TEAMS.find((x) => x.slug === (t.slug ?? t))), seen = teams.map((t) => t.crest.emblem);
    assert.equal(new Set(seen).size, seen.length, `${s.name}: ${seen.filter((e, i) => seen.indexOf(e) !== i)} used twice`);
  }
  const lum = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  for (const t of TEAMS) {
    const svg = readFileSync(new URL(`../public${t.logo}`, import.meta.url), 'utf8'), ink = svg.match(/<text x="32" y="5\d"[^>]*? fill="(#[0-9a-f]{6})"/i)[1], [a, b] = [lum(ink), lum(t.crest.c1)].sort((x, y) => y - x);
    assert.ok((a + 0.05) / (b + 0.05) >= 4, `${t.name}: initials ${ink} on ${t.crest.c1}`);
  }
});
