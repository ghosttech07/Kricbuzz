// Ask the match, over the whole match. The right answers are counted here from the raw balls, not with the app's own helpers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFacts, createAi } from '../src/ai.js';
import { createApp } from '../src/app.js';
import { fixtureOf } from '../src/game.js';

const sum = (a, f) => a.reduce((n, x) => n + f(x), 0), esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), has = (a, ...parts) => { for (const p of parts) assert.match(a, new RegExp(`(?<![\\d.])${esc(p)}(?![\\d])`), `${a} — should say ${p}`); };
const batters = (bs) => { const m = new Map(); for (const b of bs) { const x = m.get(b.batter) ?? m.set(b.batter, { name: b.batter, runs: 0, balls: 0, six: 0, four: 0, out: false }).get(b.batter); x.runs += b.runs; x.balls += b.extraType === 'wd' ? 0 : 1; x.six += b.runs === 6 ? 1 : 0; x.four += b.runs === 4 ? 1 : 0; if (b.wicket) x.out = true; } return [...m.values()]; };
const bowlers = (bs) => { const m = new Map(); for (const b of bs) { const x = m.get(b.bowler) ?? m.set(b.bowler, { name: b.bowler, runs: 0, balls: 0, w: 0 }).get(b.bowler); x.runs += b.total; x.balls += b.legal ? 1 : 0; x.w += b.wicket ? 1 : 0; } return [...m.values()]; };
const most = (list, f) => { const top = Math.max(...list.map(f)); return [top, list.filter((x) => f(x) === top).map((x) => x.name)]; };

/** A match with its first innings over and the second one under way. */
async function midChase(seed, run) {
  const ctx = await createApp({ dbPath: ':memory:', autosim: false, seed, secret: 's', redisUrl: null, llm: null, voice: null });
  try {
    const at = () => ctx.store.getState('demo'); while (at().innings < 3) ctx.sim.bowl(); while (at().innings < 4) ctx.sim.bowl(); while (at().innings === 4 && at().legal < 15) ctx.sim.bowl();
    if (at().innings !== 4) return false;
    const one = ctx.store.ballsOfInnings('demo', 3), two = ctx.store.ballsOfInnings('demo', 4), ai = createAi({ store: ctx.store });
    await run({ ctx, one, two, A: one[0].battingTeam, B: two[0].battingTeam, ask: async (q) => (await ai.ask('demo', q)), say: async (q) => { const r = await ai.ask('demo', q); assert.equal(r.source, 'data', `${q} => ${r.answer}`); return r.answer; } });
    return true;
  } finally { await ctx.close(); }
}
const matches = async (run) => { let n = 0; for (let s = 1; s < 14 && n < 4; s++) if (await midChase(s, run)) n++; assert.equal(n, 4); };

test('a question about the first innings or the other team is answered from that innings', () => matches(async ({ one, two, A, B, say }) => {
  const [r1, w1, r2, w2] = [sum(one, (b) => b.total), sum(one, (b) => +b.wicket), sum(two, (b) => b.total), sum(two, (b) => +b.wicket)];
  for (const q of ['what was the first innings score', `how many runs did ${A} make`, `what did ${A} score?`, 'score in the 1st innings']) has(await say(q), `${r1}/${w1}`, A);
  for (const q of ['what is the score?', `what is the score of ${B}`, `how many runs have ${B} scored`]) has(await say(q), `${r2}/${w2}`, B);
  const [t1, n1] = most(batters(one), (x) => x.runs); { const a = await say('who was the top scorer in the first innings'); has(a, t1); assert.ok(n1.some((n) => a.includes(n)), a); }
  const [k1, m1] = most(bowlers(one), (x) => x.w); if (k1) { const a = await say('who took the most wickets in the first innings'); has(a, k1); assert.ok(m1.some((n) => a.includes(n)), a); }
  has(await say('how many extras in the first innings'), sum(one, (b) => b.extras));
  has(await say(`how many wickets did ${A} lose`), w1); has(await say(`how many wickets have ${A} taken`), w2); has(await say(`how many wickets did ${B} take`), w1);
  const p = one[0].batter, mine = batters(one).find((x) => x.name === p); has(await say(`how many runs did ${p} score`), mine.runs, mine.balls); assert.match(await say(`is ${p} out`), mine.out ? /, out/ : /not out/);
}));

test('the whole match: top scorer, sixes, fours and wickets count both innings', () => matches(async ({ one, two, say }) => {
  const all = [...one, ...two], [t, names] = most([...batters(one), ...batters(two)], (x) => x.runs), a = await say('who is the top scorer of the match'); has(a, t); assert.ok(names.some((n) => a.includes(n)), a);
  has(await say('how many sixes in the match'), all.filter((b) => b.runs === 6).length); has(await say('how many wickets have fallen in the match'), all.filter((b) => b.wicket).length);
  const plain = await say('Who is the top scorer?'); assert.match(plain, /innings 2/); if (!batters(two).some((x) => x.runs >= t)) { has(plain, t); assert.ok(names.some((n) => plain.includes(n)), plain); } // the leader of the match is not hidden
  const both = await say('compare the two innings'); has(both, `${sum(one, (b) => b.total)}/${one.filter((b) => b.wicket).length}`, `${sum(two, (b) => b.total)}/${two.filter((b) => b.wicket).length}`);
}));

test('most sixes, most fours, the cheapest bowler, best strike rate, ducks and the best stand', () => matches(async ({ one, two, say }) => {
  for (const [q, f] of [['who hit the most sixes', (x) => x.six], ['who has hit the most fours', (x) => x.four]]) { const [n, who] = most(batters(two), f), a = await say(q); if (n) { has(a, n); assert.ok(who.every((x) => a.includes(x)) || who.length > 3, a); } else assert.match(a, /^Nobody/); }
  const done = bowlers(one).filter((x) => x.balls >= 6), cheap = Math.min(...done.map((x) => x.runs / x.balls)), a = await say('most economical bowler in the first innings'); assert.ok(done.some((x) => x.runs / x.balls === cheap && a.includes(x.name)), a); has(a, (cheap * 6).toFixed(2));
  has(await say('how many ducks in the first innings'), batters(one).filter((x) => x.out && x.runs === 0).length);
  let stand = 0, best = 0; for (const b of one) { stand += b.total; best = Math.max(best, stand); if (b.wicket) stand = 0; } has(await say('highest partnership in the first innings'), best);
}));

test('one over, the last over, the last few balls, and what is left', () => matches(async ({ two, ask, say }) => {
  const over = (n) => two.filter((b) => b.over === n - 1), runs = (l) => sum(l, (b) => b.total), legal = two.filter((b) => b.legal).length;
  for (const q of ['how many runs in over 2', 'what happened in the second over', 'how many runs came in the 2nd over?']) has(await say(q), runs(over(2)), 'Over 2');
  { const a = await say('how many runs in the last over'); has(a, runs(over(Math.floor(legal / 6))), `Over ${Math.floor(legal / 6)}`); }
  has(await say('how many runs off the last 6 balls'), runs(two.slice(-6))); assert.match(await say('how many runs in over 5'), /not (been )?bowled/i);
  has(await say('how many overs are left'), `${Math.floor((30 - legal) / 6)}.${(30 - legal) % 6}`); has(await say('how many balls have been bowled'), legal); has(await say('how many wickets are left'), 10 - two.filter((b) => b.wicket).length);
  assert.equal((await ask('how many runs in over 9')).answer.includes('5 overs'), true);
}));

test('the toss, the ground, the teams, who is ahead and the match before', () => matches(async ({ ctx, one, two, A, B, say }) => {
  has(await say('who won the toss'), ctx.store.getToss('demo', 2).winner); for (const q of ['which teams are playing', 'who is playing today']) has(await say(q), A, B);
  has(await say('where is the match being played'), fixtureOf(2).venue.name); const need = sum(one, (b) => b.total) + 1 - sum(two, (b) => b.total); has(await say('who is winning'), need); has(await say(`how many runs do ${B} need`), need);
  const old = [1, 2].map((i) => sum(ctx.store.ballsOfInnings('demo', i), (b) => b.total)), first = ctx.store.ballsOfInnings('demo', 1)[0].battingTeam, second = ctx.store.ballsOfInnings('demo', 2)[0].battingTeam; const a = await say('who won the last match'); if (old[0] === old[1]) assert.match(a, /tie/i); else assert.ok(a.startsWith(old[0] > old[1] ? first : second), a);
}));

test('questions worded in other ways get the answer to what was asked', () => matches(async ({ one, two, say }) => {
  const all = [...one, ...two], byOver = (bs) => [...new Set(bs.map((b) => b.over))].map((o) => [o + 1, sum(bs.filter((b) => b.over === o), (b) => b.total)]), [topRuns] = [Math.max(...byOver(two).map((x) => x[1]))];
  { const a = await say('which over went for the most runs'); has(a, topRuns); assert.ok(byOver(two).some(([o, r]) => r === topRuns && a.includes(`over ${o}`)), a); }
  { const [n, who] = most(bowlers(one), (x) => x.runs), a = await say('which bowler gave the most runs in the first innings'); has(a, n); assert.ok(who.some((x) => a.includes(x)), a); }
  assert.match(await say('how many wickets fell in the first innings'), new RegExp(`^${one.filter((b) => b.wicket).length} wickets? ha`));
  { const a = await say('top 3 batters of the match'), t = [...batters(one), ...batters(two)].sort((x, y) => y.runs - x.runs || x.balls - y.balls).slice(0, 3); for (const x of t) assert.ok(a.includes(`${x.name} ${x.runs}`), a); }
  { const [n] = most([...batters(one), ...batters(two)], (x) => x.runs); has(await say('who is the highest run getter in this game'), n); }
  for (const b of bowlers(one)) { const part = b.name.split(' ')[0], same = bowlers(all).filter((x) => x.name.split(' ')[0] === part); if (same.length === 1) has(await say(`how many runs has ${part} conceded`), b.runs); }
}));

test('what the balls do not say is refused, in short questions and long ones', () => matches(async ({ ask }) => {
  for (const q of ['kohli score', 'Bumrah wickets', 'How many sixes did Dhoni hit?', 'Rohit Sharma runs', 'who won the 2011 world cup', 'score yesterday', 'how many runs in the powerplay', 'any hat-trick?', 'who is the man of the match', 'how fast was the last ball', "what is Virat Kohli's average", 'who will win'])
    assert.equal((await ask(q)).source, 'refusal', `${q} => ${(await ask(q)).answer}`);
}));

test('at the end of a match, and before the first ball, the answers still make sense', async () => {
  const ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 6, secret: 's', redisUrl: null, llm: null, voice: null });
  try {
    const ai = createAi({ store: ctx.store }), say = async (q) => (await ai.ask('demo', q)).answer; assert.match(await say('what is the score'), /0\/0/); assert.match(await say('who is the top scorer'), /No balls/); assert.match(await say('who won'), /still being played/);
    while (ctx.store.getState('demo').innings < 3) ctx.sim.bowl(); const [a, b] = [1, 2].map((i) => sum(ctx.store.ballsOfInnings('demo', i), (x) => x.total)), win = ctx.store.ballsOfInnings('demo', a > b ? 1 : 2)[0].battingTeam;
    if (a !== b) for (const q of ['who won the match', 'who is winning', 'what was the result']) assert.match(await say(q), new RegExp(`${win} beat`), q); assert.match(await say('compare the two innings'), new RegExp(`${a}/.*${b}/`));
  } finally { await ctx.close(); }
});

test('before the second innings starts, a question about it says so', async () => {
  const ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 3, secret: 's', redisUrl: null, llm: null, voice: null });
  try { for (let i = 0; i < 8; i++) ctx.sim.bowl(); const f = buildFacts(ctx.store, 'demo'), ai = createAi({ store: ctx.store }), say = async (q) => (await ai.ask('demo', q)).answer; assert.match(await say('what is the second innings score'), /not (started|batted)/); assert.match(await say(`how many runs did ${f.scope.bowlingTeam} make`), /not batted/); }
  finally { await ctx.close(); }
});

test('the model is told about both innings, and may use a number from the first', () => matches(async ({ ctx, one }) => {
  const total = sum(one, (b) => b.total); let seen = ''; const ai = createAi({ store: ctx.store, llm: async (q) => { seen = q.user; return JSON.stringify({ answerable: true, answer: `The first side made ${total}.` }); } });
  const r = await ai.ask('demo', 'describe how the earlier batting went'); assert.equal(r.source, 'llm', r.answer); assert.match(r.answer, new RegExp(total)); assert.ok(seen.length < 6000, `${seen.length} letters`);
}));

test('an AI that never answers holds nobody up: the chat, the answer and the summary go on without it', async () => {
  const ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 6, secret: 's', redisUrl: null, llm: null, voice: null });
  try {
    while (ctx.store.getState('demo').innings < 2) ctx.sim.bowl(); const ai = createAi({ store: ctx.store, llm: () => new Promise(() => {}), patience: { ask: 60, chat: 60, summary: 60, lines: 60 } }), t = Date.now();
    assert.equal((await ai.moderate('what a shot')).blocked, false); assert.equal((await ai.ask('demo', 'why does it feel tense')).source, 'refusal'); const s = await ai.summarize('demo', 1); assert.equal(s.source, 'template'); assert.equal(s.highlights.length, 3);
    for (let i = 0; i < 5; i++) assert.deepEqual(await ai.writeLines(ctx.store.ballsOfInnings('demo', 1).slice(0, 3)), []); assert.ok(Date.now() - t < 2500);
  } finally { await ctx.close(); }
});

test('a "who" question names the right person, and never answers something else', () => matches(async ({ ctx, one, two, A, B, say }) => {
  const said = async (qs, names, ...parts) => { for (const q of qs) { const a = await say(q); assert.ok([names].flat().some((n) => a.includes(n)), `${q} => ${a} — should name ${names}`); has(a, ...parts); } };
  const bestB = (bs) => { const l = bowlers(bs).sort((a, b) => b.w - a.w || a.runs - b.runs); return [l.filter((x) => x.w === l[0].w && x.runs === l[0].runs).map((x) => x.name), `${l[0].w} wicket`]; };
  await said(['who bowled best', 'who bowled best and why does it matter?', 'who has bowled best so far', 'who bowled well', 'who is bowling the best'], bestB(two)[0], bestB(two)[1]);
  await said(['who bowled best in the first innings'], bestB(one)[0], bestB(one)[1]);
  const topBat = most(batters(two), (x) => x.runs); await said(['who batted best', 'who is batting best'], topBat[1], topBat[0]);
  await said(['who bowled the last ball', 'who is bowling'], two.at(-1).bowler); await said(['who bowled the first ball', 'who opened the bowling'], two[0].bowler);
  const [dots, dotBy] = most(bowlers(two).map((x) => ({ ...x, d: two.filter((b) => b.bowler === x.name && !b.total).length })), (x) => x.d); await said(['who bowled the most dots', 'which bowler has the most dot balls'], dotBy, dots);
  const [faced, facedBy] = most(batters(two), (x) => x.balls); await said(['who faced the most balls'], facedBy, faced);
  for (const q of ['who batted first', 'who bowled second']) assert.match(await say(q), new RegExp(`^${esc(A)} `)); for (const q of ['who batted second', 'who bowled first']) assert.match(await say(q), new RegExp(`^${esc(B)} `));
  for (const [bs, q] of [[one, 'who took wickets in the first innings'], [two, 'who took the wickets']]) { const a = await say(q), took = bowlers(bs).filter((x) => x.w); if (took.length) for (const x of took) has(a, x.name, x.w); else assert.match(a, /^Nobody/); }
  { const a = await say('who bowled in the first innings'); for (const x of bowlers(one)) assert.ok(a.includes(x.name), a); }
  for (const [q, hit] of [['who hit the last six', (b) => b.runs === 6], ['who hit the last boundary', (b) => b.runs === 4 || b.runs === 6]]) { const b = two.findLast(hit), a = await say(q); if (b) has(a, b.batter, `over ${b.over + 1}`); else assert.match(a, /^Nobody/); }
  { const b = one.find((x) => x.wicket), a = await say('who took the first wicket in the first innings'); if (b) has(a, b.bowler, b.dismissed); else assert.match(a, /^No wicket/); }
  { const pace = bowlers(two).filter((x) => x.balls >= 6), pool = pace.length ? pace : bowlers(two), [, names] = most(pool, (x) => x.runs / x.balls); await said(['who bowled worst', 'which bowler was most expensive'], names); }
  const { createAi: make } = await import('../src/ai.js'), ai = make({ store: ctx.store }), people = [...new Set([...one, ...two].flatMap((b) => [b.batter, b.bowler, ...(b.dismissed ? [b.dismissed] : [])])), A, B];
  for (const q of ['who hit the biggest six', 'who scored the fastest', 'who scored least', 'who is the best player', 'who bowled the most wides', 'who bowled the most overs', 'who scored the first run', 'who dropped the most', 'who runs fastest', 'who has the most sixes and why', 'who fielded best']) { const r = await ai.ask('demo', q); assert.ok(r.source === 'refusal' || people.some((n) => r.answer.includes(n)) || /^(Nobody|No )/.test(r.answer), `${q} => ${r.answer}`); }
  assert.equal((await ai.ask('demo', 'who hit the biggest six')).source, 'refusal', 'distances are not recorded');
}));
