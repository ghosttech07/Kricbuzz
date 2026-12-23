// Ground records. Every ground and team is fictional, so the "past matches" are a simulated history,
// played by the same engine as the live match and seeded by the ground's name: stable across restarts.
import { onContent, TEAMS, deliver, newInnings, mulberry32, statsOf } from './game.js';

const hash = (str) => { let h = 2166136261; for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const CACHE = new Map(); onContent.push(() => CACHE.clear());
const SEASONS = [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026];

function playInnings(bat, bowl, rng, oversLimit, target) {
  let st = { ...newInnings(1, target), innings: 1 };
  const balls = [];
  for (;;) {
    const r = deliver(st, rng, oversLimit, bat, bowl);
    balls.push(r.ball); st = r.state;
    if (r.ended) break;
  }
  return { balls, runs: st.runs, wickets: st.wickets, legal: st.legal };
}

export function playMatch(a, b, rng, oversLimit, season) {
  const aFirst = rng() < 0.5, [t1, t2] = aFirst ? [a, b] : [b, a];
  const i1 = playInnings(t1, t2, rng, oversLimit, null), i2 = playInnings(t2, t1, rng, oversLimit, i1.runs + 1);
  const chased = i2.runs > i1.runs, tied = i2.runs === i1.runs;
  const margin = chased ? `${t2.name} won by ${10 - i2.wickets} wicket${10 - i2.wickets === 1 ? '' : 's'}` : tied ? 'Match tied' : `${t1.name} won by ${i1.runs - i2.runs} run${i1.runs - i2.runs === 1 ? '' : 's'}`;
  return { season, first: t1, second: t2, i1, i2, chased, tied, result: margin,
    line: (i, t) => ({ name: t.name, runs: i.runs, wickets: i.wickets, overs: `${Math.floor(i.legal / 6)}.${i.legal % 6}` }) };
}

/** All-time record between two sides: ten simulated meetings, seeded by the pair so it never changes. */
export function headToHead([a, b], oversLimit = 5) {
  const rng = mulberry32(hash([a.slug, b.slug].sort().join('|') + '|h2h')), wins = new Map([[a.name, 0], [b.name, 0]]);
  let ties = 0; const last = [];
  for (let i = 0; i < 10; i++) {
    const m = playMatch(a, b, rng, oversLimit, SEASONS[Math.floor((i * SEASONS.length) / 10)]);
    if (m.tied) ties++; else wins.set((m.chased ? m.second : m.first).name, wins.get((m.chased ? m.second : m.first).name) + 1);
    last.push({ season: m.season, result: m.result });
  }
  return { played: 10, wins: [...wins].map(([name, n]) => ({ name, n })), ties, last: last.slice(-5).reverse() };
}

/** Records, recent results and best performers at a ground, for the two teams about to play there. */
export function venueRecords(venue, [teamA, teamB], oversLimit = 5) {
  const key = `${venue.name}|${teamA.slug}|${teamB.slug}|${oversLimit}`;
  if (CACHE.has(key)) return CACHE.get(key);
  const rng = mulberry32(hash(key)), others = TEAMS.filter((t) => t !== teamA && t !== teamB);
  const pickOther = () => others[Math.floor(rng() * others.length)];
  const pairs = [[teamA, teamB], [teamA, teamB], [teamA, pickOther()], [teamA, pickOther()], [teamA, pickOther()], [teamB, pickOther()], [teamB, pickOther()], [teamB, pickOther()], [pickOther(), pickOther()], [teamA, teamB], [pickOther(), pickOther()], [teamB, pickOther()]]
    .map(([x, y]) => (x === y ? [x, others[0]] : [x, y]));
  const played = pairs.map(([x, y], i) => playMatch(x, y, rng, oversLimit, SEASONS[Math.floor((i * SEASONS.length) / pairs.length)]));

  const rec = (m, inn, side) => ({ runs: inn.runs, wickets: inn.wickets, team: side.name, against: (side === m.first ? m.second : m.first).name, season: m.season });
  const firsts = played.map((m) => ({ ...rec(m, m.i1, m.first), m })), chases = played.filter((m) => m.chased);
  const defended = played.filter((m) => !m.chased && !m.tied);
  const all = played.flatMap((m) => [rec(m, m.i1, m.first), rec(m, m.i2, m.second)]);
  const by = (arr, f, dir) => arr.reduce((best, x) => (best == null || (dir > 0 ? f(x) > f(best) : f(x) < f(best)) ? x : best), null);
  const chaseRec = (m) => ({ ...rec(m, m.i2, m.second), target: m.i1.runs + 1 }), defRec = (m) => ({ ...rec(m, m.i1, m.first), margin: m.i1.runs - m.i2.runs });
  const fallback = (m) => (m ? chaseRec(m) : null);
  const records = {
    highestTotal: by(all, (x) => x.runs, 1), lowestTotal: by(all, (x) => x.runs, -1),
    highestChase: fallback(by(chases, (m) => m.i2.runs, 1)) ?? fallback(played[0]),
    lowestChase: fallback(by(chases, (m) => m.i2.runs, -1)) ?? fallback(played[0]),
    lowestDefended: defRec(by(defended, (m) => m.i1.runs, -1) ?? played[0]),
    averageFirstInnings: Math.round(firsts.reduce((s, x) => s + x.runs, 0) / firsts.length),
  };

  const performers = [teamA, teamB].map((t) => {
    const bat = new Map(), bowl = new Map();
    for (const m of played) for (const [inn, side] of [[m.i1, m.first], [m.i2, m.second]]) {
      const s = statsOf(inn.balls);
      if (side === t) for (const x of s.batters) { const r = bat.get(x.name) ?? { name: x.name, runs: 0, balls: 0, innings: 0, best: 0 }; r.runs += x.runs; r.balls += x.balls; r.innings++; r.best = Math.max(r.best, x.runs); bat.set(x.name, r); }
      else for (const x of s.bowlers) { const r = bowl.get(x.name) ?? { name: x.name, wickets: 0, runs: 0, balls: 0, innings: 0 }; r.wickets += x.wickets; r.runs += x.runs; r.balls += x.legalBalls; r.innings++; bowl.set(x.name, r); }
    }
    const batters = [...bat.values()].filter((x) => t.players.includes(x.name)).sort((p, q) => q.runs - p.runs || p.balls - q.balls).slice(0, 3).map((x) => ({ ...x, strikeRate: x.balls ? Math.round((x.runs / x.balls) * 10000) / 100 : 0 }));
    const bowlers = [...bowl.values()].filter((x) => t.players.includes(x.name)).sort((p, q) => q.wickets - p.wickets || p.runs - q.runs).slice(0, 3).map((x) => ({ ...x, economy: x.balls ? Math.round((x.runs / (x.balls / 6)) * 100) / 100 : 0 }));
    return { team: t.name, short: t.short, logo: t.logo, batters, bowlers };
  });

  const recent = played.slice(-6).reverse().map((m) => ({ season: m.season, result: m.result, teams: [m.line(m.i1, m.first), m.line(m.i2, m.second)] }));
  const out = { venue: { ...venue }, overs: oversLimit, matches: played.length, batFirstWins: defended.length, chaseWins: chases.length, ties: played.length - defended.length - chases.length,
    records, performers, recent, headToHead: headToHead([teamA, teamB], oversLimit), simulated: true };
  CACHE.set(key, out);
  return out;
}
