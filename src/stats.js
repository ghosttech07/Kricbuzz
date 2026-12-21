// Standings, leaders, player and team profiles. Pure functions over results and per-innings rows, so they are easy to test.
import { TEAMS, lineup } from './game.js';

const r2 = (n) => Math.round(n * 100) / 100;
const teamByName = (n) => TEAMS.find((t) => t.name === n);
const teamOfPlayer = (n) => TEAMS.find((t) => t.players.includes(n)) ?? null;
const ballsOf = (overs) => { const [o, b = '0'] = String(overs).split('.'); return Number(o) * 6 + Number(b); };
const winnerIdx = (res) => { const [a, b] = res.teams; return a.runs > b.runs ? 0 : b.runs > a.runs ? 1 : -1; };

/** Points table per competition. 2 points for a win, 1 for a tie. Net run rate counts a bowled-out side as having used all its overs. */
export function standings(results, oversLimit = 5) {
  const comps = new Map();
  for (const res of results) {
    const rows = comps.get(res.competition) ?? comps.set(res.competition, new Map()).get(res.competition), w = winnerIdx(res);
    const used = (t) => (t.wickets >= 10 ? oversLimit : ballsOf(t.overs) / 6);
    res.teams.forEach((t, i) => {
      const o = res.teams[1 - i], row = rows.get(t.name) ?? rows.set(t.name, { team: t.name, played: 0, won: 0, lost: 0, tied: 0, points: 0, forRuns: 0, forOvers: 0, againstRuns: 0, againstOvers: 0 }).get(t.name);
      row.played++; if (w === -1) { row.tied++; row.points += 1; } else if (w === i) { row.won++; row.points += 2; } else row.lost++;
      row.forRuns += t.runs; row.forOvers += used(t); row.againstRuns += o.runs; row.againstOvers += used(o);
    });
  }
  return [...comps].map(([competition, rows]) => ({ competition, rows: [...rows.values()].map(({ forRuns, forOvers, againstRuns, againstOvers, ...x }) => {
    const t = teamByName(x.team); return { ...x, short: t?.short ?? x.team, logo: t?.logo ?? null, slug: t?.slug ?? null, nrr: r2((forOvers ? forRuns / forOvers : 0) - (againstOvers ? againstRuns / againstOvers : 0)) };
  }).sort((a, b) => b.points - a.points || b.nrr - a.nrr) }));
}

function battingTotals(rows, name) {
  const mine = rows.filter((x) => x.name === name);
  const t = mine.reduce((s, x) => ({ runs: s.runs + x.runs, balls: s.balls + x.balls, fours: s.fours + x.fours, sixes: s.sixes + x.sixes, outs: s.outs + (x.out ? 1 : 0), best: Math.max(s.best, x.runs) }), { runs: 0, balls: 0, fours: 0, sixes: 0, outs: 0, best: 0 });
  return { innings: mine.length, ...t, strikeRate: t.balls ? r2((t.runs / t.balls) * 100) : 0, average: t.outs ? r2(t.runs / t.outs) : null };
}
function bowlingTotals(rows, name) {
  const mine = rows.filter((x) => x.name === name);
  const t = mine.reduce((s, x) => ({ wickets: s.wickets + x.wickets, runs: s.runs + x.runs, balls: s.balls + x.balls }), { wickets: 0, runs: 0, balls: 0 });
  const best = mine.reduce((b, x) => (b == null || x.wickets > b.wickets || (x.wickets === b.wickets && x.runs < b.runs) ? x : b), null);
  return { innings: mine.length, ...t, economy: t.balls ? r2(t.runs / (t.balls / 6)) : 0, best: best ? `${best.wickets}/${best.runs}` : null };
}
const named = (name, o) => ({ name, team: teamOfPlayer(name)?.name ?? null, ...o });

export function leaders(batRows, bowlRows, limit = 10) {
  const batters = [...new Set(batRows.map((x) => x.name))].map((n) => named(n, battingTotals(batRows, n)));
  const bowlers = [...new Set(bowlRows.map((x) => x.name))].map((n) => named(n, bowlingTotals(bowlRows, n)));
  return { batters: [...batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls).slice(0, limit), bowlers: [...bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs).slice(0, limit),
    sixes: batters.filter((x) => x.sixes > 0).sort((a, b) => b.sixes - a.sixes || b.runs - a.runs).slice(0, limit) };
}

export function playerProfile(name, batRows, bowlRows) {
  const team = teamOfPlayer(name); if (!team) return null;
  const me = lineup(team).find((x) => x.name === name);
  return { name, team: team.name, teamSlug: team.slug, logo: team.logo, role: me.role, captain: me.captain, keeper: me.keeper, batting: battingTotals(batRows, name), bowling: bowlingTotals(bowlRows, name),
    recent: batRows.filter((x) => x.name === name).sort((a, b) => b.innings - a.innings).slice(0, 5).map((x) => ({ innings: x.innings, runs: x.runs, balls: x.balls, out: !!x.out })) };
}

/** results: newest first. */
export function teamProfile(slug, results) {
  const team = TEAMS.find((t) => t.slug === slug); if (!team) return null;
  const mine = results.filter((x) => x.teams.some((t) => t.name === team.name)), rec = { played: 0, won: 0, lost: 0, tied: 0 }, h2h = new Map(), recent = [];
  for (const res of mine) {
    const i = res.teams.findIndex((t) => t.name === team.name), o = res.teams[1 - i], w = winnerIdx(res), out = w === -1 ? 'T' : w === i ? 'W' : 'L';
    rec.played++; if (out === 'W') rec.won++; else if (out === 'L') rec.lost++; else rec.tied++;
    const h = h2h.get(o.name) ?? h2h.set(o.name, { opponent: o.name, played: 0, won: 0, lost: 0, tied: 0 }).get(o.name);
    h.played++; if (out === 'W') h.won++; else if (out === 'L') h.lost++; else h.tied++;
    if (recent.length < 6) recent.push({ matchNo: res.matchNo, competition: res.competition, opponent: o.name, result: out, line: `${res.teams[i].runs}/${res.teams[i].wickets} v ${o.runs}/${o.wickets}` });
  }
  return { team: { name: team.name, short: team.short, slug: team.slug, logo: team.logo, crest: team.crest }, record: rec, form: recent.slice(0, 5).map((x) => x.result), recent,
    headToHead: [...h2h.values()].sort((a, b) => b.played - a.played), squad: lineup(team) };
}
