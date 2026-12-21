import test from 'node:test';
import assert from 'node:assert/strict';
import { winTimeline, keyMoments } from '../src/game.js';

let seq = 0;
const b = (o) => ({ seq: ++seq, innings: 1, over: 0, batter: 'A', bowler: 'B', runs: 0, extras: 0, extraType: null, total: 0, wicket: false, legal: true, ...o });
const inn = (innings, spec) => spec.map(([runs, wicket], i) => b({ innings, over: Math.floor(i / 6), runs, total: runs, wicket: !!wicket }));

test('timeline starts level and ends at the result for a chase that fails', () => {
  const first = inn(1, Array.from({ length: 30 }, () => [2, 0]));            // 60 off 30
  const second = inn(2, Array.from({ length: 30 }, () => [1, 0]));           // 30 off 30, falls short
  const t = winTimeline(first, second, 5, 40);
  assert.equal(t.length, 61);
  assert.equal(t[0].p, 50);
  assert.equal(t.at(-1).p, 100);
  assert.ok(t.every((x) => x.p >= 0 && x.p <= 100));
});
test('a chase that gets there ends at 0 for the side that batted first', () => {
  const first = inn(1, Array.from({ length: 30 }, () => [1, 0]));            // 30
  const second = inn(2, [[6, 0], [6, 0], [6, 0], [6, 0], [6, 0], [1, 0]]);   // 31 in 6
  assert.equal(winTimeline(first, second, 5, 40).at(-1).p, 0);
});
test('keyMoments returns the biggest swings first, never more than asked', () => {
  const first = inn(1, Array.from({ length: 30 }, (_, i) => [i === 3 ? 6 : 1, i === 20 ? 1 : 0]));
  const second = inn(2, Array.from({ length: 30 }, (_, i) => [i % 2, i === 5 ? 1 : 0]));
  const t = winTimeline(first, second, 5, 40), k = keyMoments(t, 3);
  assert.ok(k.length <= 3 && k.length >= 1);
  for (let i = 1; i < k.length; i++) assert.ok(Math.abs(k[i - 1].delta) >= Math.abs(k[i].delta));
  assert.ok(k.every((m) => m.ball && typeof m.delta === 'number'));
});
