import test from 'node:test';
import assert from 'node:assert/strict';
import { partnerships, partnership, shortName, shortHow } from '../src/game.js';

const b = (batter, runs, x = {}) => ({ batter, runs, total: runs + (x.extras ?? 0), extras: 0, legal: true, extraType: null, wicket: false, ...x });

test('every partnership of an innings is listed, and the last one matches the live one', () => {
  const balls = [b('A One', 4), b('B Two', 1), b('A One', 0, { wicket: true }), b('B Two', 6), b('C Three', 0, { extras: 1, extraType: 'wd', legal: false })];
  const all = partnerships(balls);
  assert.deepEqual(all.map((p) => [p.runs, p.balls, p.unbroken]), [[5, 3, false], [7, 1, true]]);
  const { unbroken, ...last } = all.at(-1);
  assert.deepEqual(last, partnership(balls));
});

test('a wicket on the last ball leaves no empty partnership, and no balls means none', () => {
  assert.equal(partnerships([b('A One', 0, { wicket: true })]).length, 1);
  assert.deepEqual(partnerships([]), []);
});

test('names and dismissals shorten to fit a phone', () => {
  assert.equal(shortName('Shaurya Ghosh'), 'S. Ghosh');
  assert.equal(shortName('Ghosh'), 'Ghosh');
  assert.equal(shortHow('c & b Krish Kulkarni'), 'c & b K. Kulkarni');
  assert.equal(shortHow('lbw b Veer Naidu'), 'lbw b V. Naidu');
  assert.equal(shortHow('b Om Kapadia'), 'b O. Kapadia');
});
