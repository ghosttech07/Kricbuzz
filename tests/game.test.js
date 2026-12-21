import test from 'node:test';
import assert from 'node:assert/strict';
import { bucketOf, pointsFor, scoreboard, oversStr, runRate, newInnings, nextDelivery, nextOver, statsOf, mulberry32, battingTeam } from '../src/game.js';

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

test('teams alternate batting by innings number', () => {
  assert.notEqual(battingTeam(1).name, battingTeam(2).name);
  assert.equal(battingTeam(1).name, battingTeam(3).name);
});
