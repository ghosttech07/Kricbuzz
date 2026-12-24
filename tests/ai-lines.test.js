import test from 'node:test';
import assert from 'node:assert/strict';
import { LINES, kindOf, createLines, asPattern } from '../src/lines.js';
import { consistentWithBall, numbersGrounded } from '../src/ai.js';
import { createApp } from '../src/app.js';

const ball = (o = {}) => ({ seq: 1, batter: 'Om Rastogi', bowler: 'Zane Kingsley', runs: 0, extras: 0, extraType: null, wicket: false, wicketType: null, dismissed: null, ...o });
const kinds = { dot: ball(), one: ball({ runs: 1 }), two: ball({ runs: 2 }), three: ball({ runs: 3 }), four: ball({ runs: 4 }), six: ball({ runs: 6 }), wd: ball({ extras: 1, extraType: 'wd' }), nb: ball({ extras: 1, extraType: 'nb' }), nbRuns: ball({ runs: 4, extras: 1, extraType: 'nb' }),
  bowled: ball({ wicket: true, wicketType: 'bowled', dismissed: 'Om Rastogi' }), caught: ball({ wicket: true, wicketType: 'caught', dismissed: 'Om Rastogi' }), lbw: ball({ wicket: true, wicketType: 'lbw', dismissed: 'Om Rastogi' }) };

test('every kind of ball has lines written by the AI, and each line is true for that ball', () => {
  assert.deepEqual(Object.keys(LINES).sort(), Object.keys(kinds).sort());
  for (const [kind, b] of Object.entries(kinds)) {
    assert.equal(kindOf(b), kind); assert.ok(LINES[kind].length >= 10, `${kind} has too few`); assert.equal(new Set(LINES[kind]).size, LINES[kind].length, `${kind} repeats itself`);
    for (const l of LINES[kind]) { const t = l.replaceAll('{batter}', b.batter).replaceAll('{bowler}', b.bowler).replaceAll('{runs}', b.runs); assert.ok(consistentWithBall(t, b) && numbersGrounded(t, b), `${kind}: ${t}`); assert.doesNotMatch(t, /[{}]|\b(he|his|him|she|her)\b/i, t); assert.match(l, /\{(batter|bowler)\}/); }
  }
});

test('a line is not used again until half of the others have been', () => {
  const { lineFor } = createLines(), n = Math.floor(LINES.dot.length / 2), seen = [];
  for (let i = 0; i < 300; i++) { const t = lineFor(ball()); assert.ok(!seen.slice(-n).includes(t), t); seen.push(t); }
});

test('a fresh AI line is kept as a pattern, without the names, only when it would be true for any ball of that kind', () => {
  assert.equal(asPattern('Om Rastogi nudges Zane Kingsley away for a single.', kinds.one), '{batter} nudges {bowler} away for a single.');
  for (const bad of ['Rastogi nudges a single.', 'Om Rastogi takes a single, the last ball of the over.', 'Another dot from Zane Kingsley.', 'Zane Kingsley beats him.', 'Lovely cricket.', 'Zane Kingsley bowls it at 140.', 'Om Rastogi {runs} it.']) assert.equal(asPattern(bad, kinds.one), null, bad);
});

test('kept lines are used, saved and still there after a restart, and the store does not grow for ever', () => {
  let saved = null; const make = () => createLines({ load: () => saved, save: (v) => { saved = v; }, cap: 3 }), a = make();
  a.learn(kinds.six, 'Om Rastogi sends Zane Kingsley miles away for six.'); a.learn(kinds.six, 'Om Rastogi sends Zane Kingsley miles away for six.');
  assert.equal(JSON.parse(saved).six.length, 1);
  assert.equal(make().size().fresh, 1);
  for (const w of ['far', 'high', 'long', 'deep']) a.learn(kinds.six, `Om Rastogi hits Zane Kingsley ${w} for six.`);
  assert.equal(JSON.parse(saved).six.length, 3);
  const seen = new Set(); for (let i = 0; i < 400; i++) seen.add(a.lineFor(kinds.six)); assert.ok([...seen].includes('Om Rastogi hits Zane Kingsley deep for six.'));
  assert.ok(createLines({ load: () => '{broken' }).lineFor(kinds.dot), 'a damaged save is ignored');
});

test('the live match gives every ball an AI-written line with every AI model down', async () => {
  const ctx = await createApp({ dbPath: ':memory:', autosim: false, secret: 's', redisUrl: null, llm: null });
  try {
    const all = new Set(Object.values(LINES).flat());
    for (let i = 0; i < 120; i++) { const { ball: b } = ctx.sim.bowl(); assert.ok(all.has(b.commentary.replaceAll(b.batter, '{batter}').replaceAll(b.bowler, '{bowler}').replace(/\b\d\b/, '{runs}')), b.commentary); }
  } finally { await ctx.close(); }
});

test('a line that names a place or a kind of delivery is refused, since none is recorded, and one kept earlier is not used', () => {
  for (const s of ['Zane Kingsley strays down the leg side for a wide.', 'Zane Kingsley sends a wide bouncer.', 'A wide, and the keeper dives for Zane Kingsley.']) { assert.equal(consistentWithBall(s, kinds.wd), false, s); assert.equal(asPattern(s, kinds.wd), null); }
  assert.equal(consistentWithBall('Om Rastogi drives through the covers for four.', kinds.four), false); assert.equal(consistentWithBall('Om Rastogi finds the boundary off Zane Kingsley.', kinds.four), true);
  const c = createLines({ load: () => JSON.stringify({ wd: ['{bowler} strays down the leg side for a wide.'] }) }); assert.equal(c.size().fresh, 0);
});
