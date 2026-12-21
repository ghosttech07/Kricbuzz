import test from 'node:test';
import assert from 'node:assert/strict';
import { ballTrack, wagonShots, pitchMap } from '../src/game.js';

const b = (o) => ({ seq: 1, innings: 1, over: 0, batter: 'A', bowler: 'B', runs: 0, extras: 0, extraType: null, total: 0, wicket: false, legal: true, ...o });

test('ballTrack is deterministic and within range', () => {
  const x = ballTrack(b({ seq: 7, runs: 4, total: 4 })), y = ballTrack(b({ seq: 7, runs: 4, total: 4 }));
  assert.deepEqual(x, y);
  assert.ok(x.angle >= 0 && x.angle < 360);
  assert.ok(x.length >= 0 && x.length <= 1 && x.line >= -1 && x.line <= 1);
});
test('a six lands beyond the rope, a single inside it, a dot has no shot', () => {
  assert.equal(ballTrack(b({ runs: 6, total: 6 })).dist >= 1, true);
  const four = ballTrack(b({ runs: 4, total: 4 })).dist;
  assert.ok(four >= 0.95 && four <= 1);
  assert.ok(ballTrack(b({ runs: 1, total: 1 })).dist < 0.8);
  assert.equal(ballTrack(b({ runs: 0 })).dist, null);
});
test('wagonShots keeps scoring shots of one batter or all, newest last', () => {
  const balls = [b({ seq: 1, runs: 1, total: 1 }), b({ seq: 2, runs: 0 }), b({ seq: 3, batter: 'C', runs: 4, total: 4 }), b({ seq: 4, extraType: 'wd', extras: 1, total: 1 })];
  assert.equal(wagonShots(balls).length, 2);
  assert.equal(wagonShots(balls, 'C').length, 1);
});
test('pitchMap buckets by length and marks wickets', () => {
  const balls = [b({ seq: 1 }), b({ seq: 2 }), b({ seq: 3, wicket: true }), b({ seq: 4, extraType: 'wd', legal: false })];
  const m = pitchMap(balls);
  assert.equal(m.points.length, 3);
  assert.equal(m.points.filter((p) => p.wicket).length, 1);
  assert.equal(Object.values(m.zones).reduce((s, n) => s + n, 0), 3);
});
