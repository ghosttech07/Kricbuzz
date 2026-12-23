import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ballSteps, scoreAt, overs, phases, progression, mergeMarks, ticks, rateSteps, manhattan } from '../public/graphs.js';
const src = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url), 'utf8');
const b = (over, total, wicket = false, legal = true) => ({ over, total, wicket, legal });

test('the worm follows the score ball by ball, and an extra adds runs without using a ball', () => {
  const s = ballSteps([b(0, 1), b(0, 4), b(0, 1, false, false), b(0, 0, true)]);
  assert.deepEqual(s.map((x) => [x.n, x.runs, x.wkts]), [[0, 0, 0], [1, 1, 0], [2, 5, 0], [2, 6, 0], [3, 6, 1]]);
  assert.equal(scoreAt(s, 2).runs, 6); assert.equal(scoreAt(s, 99).wkts, 1); assert.equal(scoreAt(s, 0).runs, 0);
  assert.equal(overs(10), '1.4'); assert.equal(overs(12), '2.0');
});

test('an innings is cut into powerplay, middle and death overs for any match length', () => {
  assert.deepEqual(phases(20), [[1, 6], [7, 14], [15, 20]]); assert.deepEqual(phases(5), [[1, 2], [3, 4], [5, 5]]);
  for (const n of [1, 2, 3, 10, 50]) { const p = phases(n); assert.equal(p[0][0], 1); assert.equal(p.at(-1)[1], n); p.forEach(([f, t], i) => { assert.ok(f <= t); if (i) assert.equal(f, p[i - 1][1] + 1); }); }
});

test('innings progression adds up to the score, stops at the over reached and places each wicket', () => {
  const balls = [b(0, 4), b(0, 0, true), b(1, 4), b(2, 6), b(2, 0, true)], p = progression(balls, 5);
  assert.deepEqual(p.map((x) => [x.label, x.runs, x.marks]), [['1-2', 8, [0.5]], ['3', 6, [1]]]);
  assert.deepEqual(progression([b(0, 0, true)], 5)[0].marks, [0]); assert.deepEqual(progression([], 5), []);
  assert.deepEqual(mergeMarks([10, 20, 90], 24), [{ at: 15, n: 2 }, { at: 90, n: 1 }]);
});

test('Manhattan bars include an over with no runs, and the axis covers the tallest bar', () => {
  assert.deepEqual(manhattan([b(0, 4), b(2, 1, true)]).map((o) => [o.runs, o.wickets, o.total, o.wkts]), [[4, 0, 4, 0], [0, 0, 4, 0], [1, 1, 5, 1]]);
  for (const m of [0, 1, 7, 13, 24, 60, 190]) { const t = ticks(m); assert.equal(t[0], 0); assert.ok(t.at(-1) >= m && t.length >= 3 && t.length <= 8, `${m}: ${t}`); assert.ok(t.every(Number.isInteger)); }
});

test('run rate is runs an over at the end of each over, and at the latest ball', () => {
  const six = Array.from({ length: 6 }, () => b(0, 1));
  assert.deepEqual(rateSteps([...six, b(1, 3), b(1, 3), b(1, 3)]).map((x) => [x.n, x.rate]), [[6, 6], [9, 10]]);
  assert.deepEqual(rateSteps([]), []);
});

test('Graphs is a tab right after Statistics, in live and finished matches, and works offline', () => {
  const app = src('app.js');
  for (const name of ['TABS', 'PAST_TABS']) { const t = app.match(new RegExp(`const ${name} = \\[(.*?)\\]`))[1].replace(/['\s]/g, '').split(','); assert.equal(t[t.indexOf('stats') + 1], 'graphs'); }
  assert.match(app, /graphs: 'Graphs'/); assert.match(src('sw.js'), /'\/graphs\.js'/);
});
