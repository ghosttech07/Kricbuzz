// Pure cricket logic: no I/O, fully unit-testable.
export const BUCKETS = ['0-5', '6-10', '11+'];

export const TEAMS = [
  { name: 'Coastal Kings', short: 'CK', logo: '/teams/coastal-kings.svg', players: ['Arjun Rao', 'Vikram Nair', 'Dev Malhotra', 'Rohan Iyer', 'Sameer Khan', 'Kabir Singh', 'Nikhil Joshi', 'Tarun Bedi', 'Imran Qureshi', 'Harsh Vora', 'Yash Pandey'] },
  { name: 'Hill Strikers', short: 'HS', logo: '/teams/hill-strikers.svg', players: ['Aman Thakur', 'Rahul Bisht', 'Siddharth Negi', 'Karan Rawat', 'Manoj Chauhan', 'Pranav Dogra', 'Lakshya Sood', 'Ishaan Verma', 'Farhan Mir', 'Gaurav Bhatt', 'Neel Rana'] },
];

export const bucketOf = (runs) => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');

/** 10 for the right bucket, 3 for an adjacent one, else 0. */
export function pointsFor(predicted, actual) {
  const d = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(actual));
  return d === 0 ? 10 : d === 1 ? 3 : 0;
}

export const oversStr = (legal) => `${Math.floor(legal / 6)}.${legal % 6}`;
export const runRate = (runs, legal) => (legal ? Math.round((runs / (legal / 6)) * 100) / 100 : 0);

/** Scorecard for ONE innings from its balls. Overs count legal deliveries only. */
export function scoreboard(balls) {
  let runs = 0, wickets = 0, legal = 0;
  for (const b of balls) { runs += b.total; wickets += b.wicket ? 1 : 0; legal += b.legal ? 1 : 0; }
  return { runs, wickets, legalBalls: legal, overs: oversStr(legal), runRate: runRate(runs, legal) };
}

export const battingTeam = (innings) => TEAMS[(innings - 1) % 2];
export const bowlingTeam = (innings) => TEAMS[innings % 2];

export function newInnings(innings, target = null) {
  return { innings, legal: 0, runs: 0, wickets: 0, striker: 0, nonStriker: 1, nextBatter: 2, target };
}

function pick(rng, table) {
  const total = table.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [v, w] of table) { if ((r -= w) < 0) return v; }
  return table[table.length - 1][0];
}

const OUTCOMES = [['run0', 30], ['run1', 30], ['run2', 8], ['run3', 1], ['run4', 11], ['run6', 6], ['wicket', 5], ['wide', 4], ['noball', 2]];
const WICKETS = ['bowled', 'caught', 'lbw'];

/** Generate the next delivery from the innings state. Returns {ball, state, overDone, ended}. */
export function nextDelivery(state, rng, oversLimit) {
  const bat = battingTeam(state.innings), bowl = bowlingTeam(state.innings);
  const over = Math.floor(state.legal / 6);
  const o = pick(rng, OUTCOMES);
  const ball = {
    innings: state.innings, over, ball: (state.legal % 6) + 1, legal: true, runs: 0, extras: 0, extraType: null,
    total: 0, wicket: false, wicketType: null, batter: bat.players[state.striker], bowler: bowl.players[6 + (over % 5)],
    dismissed: null, battingTeam: bat.name,
  };
  if (o === 'wide') Object.assign(ball, { legal: false, extras: 1, extraType: 'wd' });
  else if (o === 'noball') Object.assign(ball, { legal: false, extras: 1, extraType: 'nb', runs: pick(rng, [[0, 4], [1, 3], [4, 2], [6, 1]]) });
  else if (o === 'wicket') Object.assign(ball, { wicket: true, wicketType: pick(rng, WICKETS.map((w) => [w, 1])), dismissed: ball.batter });
  else ball.runs = Number(o.slice(3));
  ball.total = ball.runs + ball.extras;

  const s = { ...state };
  s.runs += ball.total;
  if (ball.legal) s.legal += 1;
  if (ball.wicket) { s.wickets += 1; if (s.wickets < 10) s.striker = s.nextBatter++; }
  else if (ball.runs % 2 === 1) [s.striker, s.nonStriker] = [s.nonStriker, s.striker];
  const overEnd = ball.legal && s.legal % 6 === 0;
  if (overEnd) [s.striker, s.nonStriker] = [s.nonStriker, s.striker];
  const ended = s.legal >= oversLimit * 6 || s.wickets >= 10 || (s.target != null && s.runs >= s.target);
  return { ball, state: s, overDone: overEnd || ended, ended };
}

/** First over of the innings that has not started (null when the innings is complete). */
export function nextOver(state, oversLimit) {
  const o = state.legal % 6 === 0 ? state.legal / 6 : Math.floor(state.legal / 6) + 1;
  return o < oversLimit ? o : null;
}

/** Batting / bowling aggregates for a list of balls (any scope). */
export function statsOf(balls) {
  const bat = new Map(), bowl = new Map();
  const b = (n) => bat.get(n) ?? bat.set(n, { name: n, runs: 0, balls: 0, fours: 0, sixes: 0, out: false }).get(n);
  const w = (n) => bowl.get(n) ?? bowl.set(n, { name: n, legalBalls: 0, runs: 0, wickets: 0 }).get(n);
  let fours = 0, sixes = 0, wides = 0, noBalls = 0;
  for (const x of balls) {
    const bt = b(x.batter), bw = w(x.bowler);
    if (x.extraType !== 'wd') bt.balls += 1;
    bt.runs += x.runs;
    if (x.runs === 4) { bt.fours++; fours++; }
    if (x.runs === 6) { bt.sixes++; sixes++; }
    if (x.extraType === 'wd') wides++;
    if (x.extraType === 'nb') noBalls++;
    if (x.wicket) { b(x.dismissed).out = true; bw.wickets++; }
    bw.runs += x.total; if (x.legal) bw.legalBalls++;
  }
  const batters = [...bat.values()].sort((p, q) => q.runs - p.runs || p.balls - q.balls);
  const bowlers = [...bowl.values()].sort((p, q) => q.wickets - p.wickets || p.runs - q.runs);
  return { batters, bowlers, fours, sixes, wides, noBalls, extras: wides + noBalls };
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Full scorecard for one innings: batting card, bowling figures, extras, fall of wickets. Pure, so the browser can import it too. */
export function buildScorecard(balls, innings, crease = {}) {
  const bat = battingTeam(innings), bowl = bowlingTeam(innings);
  const s = statsOf(balls), sb = scoreboard(balls);
  const dismissal = new Map();
  const fallOfWickets = [];
  let runs = 0;
  for (const b of balls) {
    runs += b.total;
    if (b.wicket) {
      const how = b.wicketType === 'caught' ? `c & b ${b.bowler}` : b.wicketType === 'lbw' ? `lbw b ${b.bowler}` : `b ${b.bowler}`;
      dismissal.set(b.dismissed, how);
      fallOfWickets.push({ wicket: fallOfWickets.length + 1, runs, batter: b.dismissed, over: `${b.over}.${b.ball}` });
    }
  }
  const stat = new Map(s.batters.map((x) => [x.name, x]));
  const appeared = new Set([...stat.keys(), crease.striker, crease.nonStriker].filter(Boolean));
  const batting = bat.players.filter((n) => appeared.has(n)).map((name) => {
    const x = stat.get(name) ?? { runs: 0, balls: 0, fours: 0, sixes: 0 };
    return { name, runs: x.runs, balls: x.balls, fours: x.fours, sixes: x.sixes, strikeRate: x.balls ? Math.round((x.runs / x.balls) * 10000) / 100 : 0,
      out: dismissal.has(name), how: dismissal.get(name) ?? null, onStrike: name === crease.striker, atCrease: name === crease.striker || name === crease.nonStriker };
  });
  const bowling = s.bowlers.map((x) => ({ name: x.name, overs: oversStr(x.legalBalls), legalBalls: x.legalBalls, runs: x.runs, wickets: x.wickets, economy: runRate(x.runs, x.legalBalls) }));
  return { innings, battingTeam: bat.name, bowlingTeam: bowl.name, total: sb, batting, yetToBat: bat.players.filter((n) => !appeared.has(n)), bowling,
    extras: { wides: s.wides, noBalls: s.noBalls, total: s.extras }, fallOfWickets };
}

/** Who is on strike after these balls (same rules as nextDelivery), so clients never need a server round trip per ball. */
export function creaseOf(balls, innings) {
  const p = battingTeam(innings).players;
  let striker = 0, nonStriker = 1, next = 2, wickets = 0, legal = 0;
  for (const b of balls) {
    if (b.legal) legal += 1;
    if (b.wicket) { wickets += 1; if (wickets < 10) striker = next++; }
    else if (b.runs % 2 === 1) [striker, nonStriker] = [nonStriker, striker];
    if (b.legal && legal % 6 === 0) [striker, nonStriker] = [nonStriker, striker];
  }
  return { striker: p[striker], nonStriker: p[nonStriker] };
}
