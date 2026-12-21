import test from 'node:test';
import assert from 'node:assert/strict';
import { winProbability, projectedScore, partnership, overByOver, inningsFacts, playerOfMatch } from '../src/game.js';

const ball = (o, runs, extra = {}) => ({ over: o, legal: !extra.extraType, runs, extras: extra.extraType ? 1 : 0, extraType: extra.extraType ?? null, total: runs + (extra.extraType ? 1 : 0), wicket: !!extra.wicket, batter: extra.batter ?? 'A', bowler: extra.bowler ?? 'X', dismissed: extra.wicket ? (extra.batter ?? 'A') : null, wicketType: extra.wicket ? 'bowled' : null });

test('win probability moves the way a cricket fan expects', () => {
  const L = 5, easy = winProbability({ runs: 40, wickets: 1, legal: 24, target: 42, oversLimit: L });
  const hard = winProbability({ runs: 30, wickets: 6, legal: 28, target: 70, oversLimit: L });
  assert.ok(easy > 85, `needing 2 off 6 balls with 9 wickets in hand: ${easy}`);
  assert.ok(hard < 5, `needing 40 off 2 balls: ${hard}`);
  assert.ok(winProbability({ runs: 20, wickets: 1, legal: 12, target: 50, oversLimit: L }) > winProbability({ runs: 20, wickets: 6, legal: 12, target: 50, oversLimit: L }), 'wickets in hand matter');
  assert.equal(winProbability({ runs: 50, wickets: 3, legal: 20, target: 50, oversLimit: L }), 100);
  assert.equal(winProbability({ runs: 30, wickets: 3, legal: 30, target: 50, oversLimit: L }), 0);
  const fresh = winProbability({ runs: 0, wickets: 0, legal: 0, target: null, oversLimit: L });
  assert.ok(fresh >= 45 && fresh <= 55, `a first ball is a coin flip: ${fresh}`);
  assert.ok(winProbability({ runs: 70, wickets: 1, legal: 24, target: null, oversLimit: L }) > 70, 'a big first-innings total is good for the batting side');
  const s = { runs: 22, wickets: 2, legal: 14, target: 55, oversLimit: L };
  assert.equal(winProbability(s), winProbability({ ...s }), 'same input, same answer');
});

test('projected score gives the current-rate figure and an expected figure', () => {
  const p = projectedScore({ runs: 20, wickets: 1, legal: 12, oversLimit: 5 });
  assert.equal(p.atCurrentRate, 50); // 20 off 2 overs = 10 an over, 3 overs left
  assert.ok(p.expected > 20 && p.expected < 90);
  assert.equal(projectedScore({ runs: 0, wickets: 0, legal: 0, oversLimit: 5 }).atCurrentRate, null);
});

test('partnership counts from the last wicket', () => {
  const balls = [ball(0, 4, { batter: 'A' }), ball(0, 1, { batter: 'A' }), ball(0, 0, { batter: 'A', wicket: true }), ball(0, 2, { batter: 'C' }), ball(0, 1, { batter: 'D' }), ball(0, 6, { batter: 'D' })];
  const p = partnership(balls);
  assert.equal(p.runs, 9); assert.equal(p.balls, 3);
  assert.deepEqual(p.batters.map((b) => [b.name, b.runs]).sort(), [['C', 2], ['D', 7]]);
  assert.equal(partnership([]).runs, 0);
});

test('over by over adds up to the total and counts wickets', () => {
  const balls = [ball(0, 4), ball(0, 0, { wicket: true }), ball(1, 6), ball(1, 0, { extraType: 'wd' })];
  const o = overByOver(balls);
  assert.deepEqual(o.map((x) => [x.over, x.runs, x.wickets]), [[0, 4, 1], [1, 7, 0]]);
  assert.equal(o.reduce((s, x) => s + x.runs, 0), balls.reduce((s, b) => s + b.total, 0));
});

test('innings facts: powerplay, dots and boundaries', () => {
  const balls = [ball(0, 0), ball(0, 4), ball(1, 6), ball(2, 0), ball(2, 1), ball(2, 0, { extraType: 'wd' })];
  const f = inningsFacts(balls, 2);
  assert.deepEqual(f.powerplay, { runs: 10, wickets: 0, overs: 2 }); assert.equal(f.dotPct, 40); assert.equal(f.boundaryPct, 40); assert.equal(f.fours, 1); assert.equal(f.sixes, 1);
});

test('player of the match: best all-round contribution', () => {
  const a = [ball(0, 6, { batter: 'Star' }), ball(0, 6, { batter: 'Star' }), ball(0, 1, { batter: 'Other', bowler: 'Q' })], b = [ball(0, 1, { batter: 'Z', bowler: 'Bowl' })];
  assert.equal(playerOfMatch(a, b).name, 'Star');
  const c = [ball(0, 0, { batter: 'P', wicket: true, bowler: 'Ace' }), ball(0, 0, { batter: 'Q', wicket: true, bowler: 'Ace' }), ball(0, 0, { batter: 'R', wicket: true, bowler: 'Ace' }), ball(1, 1, { batter: 'S', bowler: 'Ace' })];
  assert.equal(playerOfMatch(c, [ball(0, 8, { batter: 'Mid' })]).name, 'Ace');
});
