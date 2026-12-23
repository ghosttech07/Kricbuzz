import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { partnerships, partnership, shortName, shortHow, buildScorecard, battingTeam, bowlingTeam } from '../src/game.js';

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
  assert.equal(shortName('Shaurya Ghosh'), 'S Ghosh');
  assert.equal(shortName('Ghosh'), 'Ghosh');
  assert.equal(shortHow('c & b Krish Kulkarni'), 'c & b Kulkarni');
  assert.equal(shortHow('lbw b Veer Naidu'), 'lbw b Naidu');
  assert.equal(shortHow('b Om Kapadia'), 'b Kapadia');
  // the first letter comes back only when two fielders share a surname
  assert.equal(shortHow('c Dev Shah b Om Kapadia', ['Dev Shah', 'Om Kapadia', 'Yash Kapadia']), 'c Shah b O Kapadia');
});

test('every catch names its catcher from the fielding side, and always the same one', () => {
  const kinds = new Set(); let keeper = 0, n = 0;
  for (let seq = 1; seq <= 400; seq++) {
    const field = bowlingTeam(1).players, ball = { seq, innings: 1, over: 0, ball: 1, legal: true, runs: 0, extras: 0, total: 0, wicket: true, wicketType: 'caught', batter: battingTeam(1).players[0], dismissed: battingTeam(1).players[0], bowler: field[7] };
    const how = buildScorecard([ball], 1).batting[0].how; assert.equal(how, buildScorecard([ball], 1).batting[0].how);
    if (how === `c & b ${field[7]}`) { kinds.add('own'); continue; }
    const m = how.match(/^c (.+) b (.+)$/); assert.ok(m, how); assert.ok(field.includes(m[1])); assert.notEqual(m[1], field[7]); assert.equal(m[2], field[7]);
    n++; if (m[1] === field[4]) keeper++;
  }
  assert.ok(kinds.has('own')); assert.ok(keeper / n > 0.2 && keeper / n < 0.45, 'the keeper takes the most');
});

test('the batting card marks the captain and the wicketkeeper', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8'), row = app.slice(app.indexOf('const batTable'), app.indexOf('const bowlTable'));
  assert.match(row, /markOf\(/); assert.match(app, /captain \? '\(c\)'/); assert.match(app, /keeper \? '\(wk\)'/);
});
