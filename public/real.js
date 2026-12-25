/* The real match: a scorecard and a score line at any ball of the playback. Shared by the server's tests and the page. */
const oversOf = (n) => `${Math.floor(n / 6)}.${n % 6}`, rate = (runs, legal) => (legal ? Math.round((runs / legal) * 600) / 100 : 0);
/** What the front page shows without asking the server. A test keeps it equal to the data. */
export const REAL = { title: "ICC Men's T20 World Cup 2024, Final", place: 'Kensington Oval, Bridgetown', date: '29 June 2024', result: 'India won by 7 runs',
  teams: [{ name: 'India', score: '176/7', overs: '20 ov' }, { name: 'South Africa', score: '169/8', overs: '20 ov' }] };

export const upTo = (m, seq, innings) => m.balls.filter((b) => b.innings === innings && b.seq <= seq);
const total = (balls) => { const s = balls.at(-1)?.score ?? { runs: 0, wickets: 0 }, legal = balls.filter((b) => b.legal).length; return { runs: s.runs, wickets: s.wickets, legalBalls: legal, overs: oversOf(legal), runRate: rate(s.runs, legal) }; };
function how(b) {
  const by = b.fielders.join(' and ');
  return b.wicketType === 'caught' ? (by === b.bowler ? `c & b ${b.bowler}` : `c ${by} b ${b.bowler}`) : b.wicketType === 'stumped' ? `st ${by} b ${b.bowler}` : b.wicketType === 'lbw' ? `lbw b ${b.bowler}` : b.wicketType === 'run out' ? `run out${by ? ` (${by})` : ''}` : b.wicketType === 'bowled' ? `b ${b.bowler}` : `${b.wicketType} b ${b.bowler}`;
}
/** The scorecard of one innings when ball `seq` has been bowled. Byes, leg-byes and run outs are not the bowler's. */
export function realCard(m, seq, innings) {
  const balls = upTo(m, seq, innings), next = m.balls[balls.at(-1)?.seq ?? m.balls.findIndex((b) => b.innings === innings)], last = balls.at(-1), bat = new Map(), bowl = new Map(), fallOfWickets = [], extras = { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 };
  const B = (n) => bat.get(n) ?? bat.set(n, { name: n, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, how: null }).get(n), W = (n) => bowl.get(n) ?? bowl.set(n, { name: n, legalBalls: 0, runs: 0, wickets: 0 }).get(n);
  for (const b of balls) {
    const x = B(b.batter), w = W(b.bowler), kind = { wd: 'wides', nb: 'noBalls', b: 'byes', lb: 'legByes' }[b.extraType]; B(b.nonStriker);
    if (b.extraType !== 'wd') x.balls++; x.runs += b.runs; if (b.runs === 4) x.fours++; if (b.runs === 6) x.sixes++;
    if (kind) { extras[kind] += b.extras; extras.total += b.extras; }
    if (b.legal) w.legalBalls++; w.runs += b.total - (['b', 'lb'].includes(b.extraType) ? b.extras : 0);
    if (b.wicket) { Object.assign(B(b.dismissed), { out: true, how: how(b) }); if (b.wicketType !== 'run out') w.wickets++; fallOfWickets.push({ wicket: b.score.wickets, runs: b.score.runs, batter: b.dismissed, over: `${b.over}.${b.ball}` }); }
  }
  const pair = next?.innings === innings ? [next.batter, next.nonStriker] : last ? [last.batter, last.nonStriker].filter((n) => !B(n).out) : [], on = next?.innings === innings ? next.batter : null; pair.forEach(B);
  const [batSide, bowlSide] = innings === 1 ? m.teams : [...m.teams].reverse();
  return { innings, battingTeam: batSide.name, bowlingTeam: bowlSide.name, sides: { bat: batSide, bowl: bowlSide }, total: total(balls), extras, fallOfWickets, yetToBat: batSide.players.filter((n) => !bat.has(n)),
    batting: [...bat.values()].map((x) => ({ ...x, strikeRate: x.balls ? Math.round((x.runs / x.balls) * 10000) / 100 : 0, onStrike: x.name === on, atCrease: pair.includes(x.name) })),
    bowling: [...bowl.values()].map((x) => ({ ...x, overs: oversOf(x.legalBalls), economy: rate(x.runs, x.legalBalls) })) };
}
/** The score of both sides, and the line under it, when ball `seq` has been bowled. */
export function realState(m, seq) {
  const innings = m.balls[seq - 1]?.innings ?? 1, scores = [1, 2].map((n) => total(upTo(m, seq, n))), [a, b] = scores, target = m.target, left = m.oversLimit * 6 - b.legalBalls, first = m.balls.findLast((x) => x.innings === 1).seq;
  const line = !seq ? 'The match is about to start' : seq >= m.balls.length ? m.result : seq < first ? `${m.teams[0].name} are batting · Run rate ${a.runRate.toFixed(2)}` : seq === first ? `${m.teams[1].name} need ${target} to win`
    : `${m.teams[1].name} need ${target - b.runs} run${target - b.runs === 1 ? '' : 's'} from ${left} ball${left === 1 ? '' : 's'}`;
  return { innings, scores, line, over: seq >= m.balls.length };
}
