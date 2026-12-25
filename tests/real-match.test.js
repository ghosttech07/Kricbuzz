import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { realMatch } from '../src/realmatch.js';
import { REAL, realCard, realState } from '../public/real.js';
import { createApp } from '../src/app.js';

const m = realMatch(), sum = (l, f) => l.reduce((n, x) => n + f(x), 0), inn = (n) => m.balls.filter((b) => b.innings === n);
const card = (n) => realCard(m, inn(n).at(-1).seq, n);

test('the 2024 final has its real scores, result and best performances', () => {
  assert.deepEqual([1, 2].map((n) => { const t = card(n).total; return `${t.runs}/${t.wickets} (${t.overs})`; }), ['176/7 (20.0)', '169/8 (20.0)']);
  assert.equal(m.result, 'India won by 7 runs'); assert.equal(m.playerOfMatch, 'V Kohli'); assert.equal(m.toss, 'India won the toss and chose to bat first');
  const bat = (n, who) => { const x = card(n).batting.find((p) => p.name === who); return [x.runs, x.balls]; }, bowl = (n, who) => { const x = card(n).bowling.find((p) => p.name === who); return [x.wickets, x.runs, x.overs]; };
  assert.deepEqual([bat(1, 'V Kohli'), bat(1, 'AR Patel'), bat(2, 'H Klaasen')], [[76, 59], [47, 31], [52, 27]]);
  const rates = (n, list, who, k) => card(n)[list].find((p) => p.name === who)[k]; assert.deepEqual([rates(1, 'batting', 'V Kohli', 'strikeRate'), rates(2, 'batting', 'H Klaasen', 'strikeRate'), rates(2, 'bowling', 'JJ Bumrah', 'economy')], [128.81, 192.59, 4.5]);
  assert.deepEqual([bowl(2, 'HH Pandya'), bowl(2, 'JJ Bumrah'), bowl(2, 'Arshdeep Singh'), bowl(1, 'KA Maharaj'), bowl(1, 'A Nortje')], [[3, 20, '3.0'], [2, 18, '4.0'], [2, 20, '4.0'], [2, 23, '3.0'], [2, 26, '4.0']]);
});

test('both innings add up at every ball, and byes and run outs are not held against the bowler', () => {
  assert.deepEqual(m.balls.map((b) => b.seq), m.balls.map((_, i) => i + 1));
  for (const b of m.balls) {
    const c = realCard(m, b.seq, b.innings), so = inn(b.innings).filter((x) => x.seq <= b.seq), byes = sum(so.filter((x) => ['b', 'lb'].includes(x.extraType)), (x) => x.extras), outs = so.filter((x) => x.wicketType === 'run out').length;
    assert.equal(c.total.runs, sum(so, (x) => x.total)); assert.deepEqual([b.score.runs, b.score.wickets], [c.total.runs, c.total.wickets]);
    assert.equal(sum(c.batting, (x) => x.runs) + c.extras.total, c.total.runs); assert.equal(sum(c.bowling, (x) => x.runs) + byes, c.total.runs); assert.equal(sum(c.bowling, (x) => x.wickets) + outs, c.total.wickets);
    assert.equal(c.batting.filter((x) => x.out).length, c.total.wickets); assert.ok(c.batting.filter((x) => x.atCrease).length <= 2); assert.equal(c.batting.length + c.yetToBat.length, 11);
    assert.equal(c.extras.wides + c.extras.noBalls + c.extras.byes + c.extras.legByes, c.extras.total);
  }
  assert.ok(m.balls.some((b) => b.extraType === 'lb') && m.balls.some((b) => b.wicketType === 'run out'));
});

test('every ball matches the source file, and the source file is whole', () => {
  const raw = JSON.parse(readFileSync(new URL('../data/1415755.json', import.meta.url))), all = raw.innings.flatMap((i) => i.overs.flatMap((o) => o.deliveries.map((d) => [i.team, o.over, d])));
  assert.equal(all.length, m.balls.length);
  all.forEach(([team, over, d], i) => { const b = m.balls[i]; assert.deepEqual([b.battingTeam, b.over, b.batter, b.nonStriker, b.bowler, b.runs, b.extras, b.total, b.dismissed ?? undefined], [team, over, d.batter, d.non_striker, d.bowler, d.runs.batter, d.runs.extras, d.runs.total, d.wickets?.[0].player_out]); });
});

test('each line says only what the ball record says', () => {
  for (const b of m.balls) {
    assert.ok(b.commentary); if (b.wicket) { assert.match(b.commentary, /^Wicket/); assert.ok(b.commentary.includes(b.dismissed)); }
    else if (b.extraType === 'wd') assert.match(b.commentary, /wide/i); else if (b.extraType === 'nb') assert.match(b.commentary, /no-ball/i); else if (b.runs === 4) assert.match(b.commentary, /^Four/); else if (b.runs === 6) assert.match(b.commentary, /^Six/); else if (!b.total) assert.match(b.commentary, /^No run/);
  }
  assert.ok(m.balls.some((b) => /50 for V Kohli, from 48 balls/.test(b.commentary)));
});

test('the score line follows the match from the first ball to the result', () => {
  assert.match(realState(m, 0).line, /about to start/); assert.match(realState(m, 10).line, /^India are batting/);
  const end1 = inn(1).at(-1).seq; assert.equal(realState(m, end1).line, 'South Africa need 177 to win'); assert.match(realState(m, end1 + 30).line, /^South Africa need \d+ runs from \d+ balls$/); assert.equal(realState(m, m.balls.length).line, 'India won by 7 runs');
  const s = realState(m, end1 + 1); assert.deepEqual([s.innings, s.scores[0].runs, s.scores[1].runs], [2, 176, m.balls[end1].total]);
});

test('the front card says the same as the data', () => {
  assert.deepEqual([REAL.teams.map((t) => `${t.name} ${t.score}`), REAL.result, REAL.place], [[1, 2].map((n) => { const t = card(n).total; return `${m.teams[n - 1].name} ${t.runs}/${t.wickets}`; }), m.result, `${m.venue.name}, ${m.venue.city}`]);
});

test('anyone can read it, the source is credited, and the required match list is untouched', async () => {
  const c = await createApp({ dbPath: ':memory:', autosim: false, secret: 's', redisUrl: null, llm: null, voice: null }); await c.listen(0); const url = `http://127.0.0.1:${c.server.address().port}`;
  try {
    const r = await fetch(`${url}/api/real-match`), j = await r.json(); assert.equal(r.status, 200); assert.equal(j.real, true); assert.equal(j.balls.length, m.balls.length);
    assert.match(j.source.name, /Cricsheet/); assert.match(j.source.licence, /Open Data Commons Attribution/); assert.equal((await fetch(`${url}/real.js`)).status, 200);
    const list = await (await fetch(`${url}/api/matches`)).json(); assert.ok(!JSON.stringify(list).includes('Kensington'), 'the required match list is as it was');
  } finally { await c.close(); }
});
