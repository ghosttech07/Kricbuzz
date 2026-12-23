// Standings, leaders, player and team profiles. Pure functions over results and per-innings rows, so they are easy to test.
import { onContent, TEAMS, SERIES, squadOf } from './game.js';

const r2 = (n) => Math.round(n * 100) / 100;
const teamByName = (n) => TEAMS.find((t) => t.name === n);
const teamOfPlayer = (n) => TEAMS.find((t) => squadOf(t).some((p) => p.name === n)) ?? null;
const ballsOf = (overs) => { const [o, b = '0'] = String(overs).split('.'); return Number(o) * 6 + Number(b); };
const winnerIdx = (res) => { const [a, b] = res.teams; return a.runs > b.runs ? 0 : b.runs > a.runs ? 1 : -1; };

/** Points table per competition. 2 points for a win, 1 for a tie. Net run rate counts a bowled-out side as having used all its overs. */
export function standings(results, oversLimit = 5) {
  const comps = new Map();
  for (const res of results) {
    const rows = comps.get(res.competition) ?? comps.set(res.competition, new Map()).get(res.competition), w = winnerIdx(res);
    const used = (t) => (t.wickets >= 10 ? oversLimit : ballsOf(t.overs) / 6);
    res.teams.forEach((t, i) => {
      const o = res.teams[1 - i], row = rows.get(t.name) ?? rows.set(t.name, { team: t.name, played: 0, won: 0, lost: 0, tied: 0, points: 0, forRuns: 0, forOvers: 0, againstRuns: 0, againstOvers: 0, form: [] }).get(t.name);
      if (row.form.length < 5) row.form.push(w === -1 ? 'T' : w === i ? 'W' : 'L'); // results arrive newest first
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

/** What a player did in the latest match where they batted or bowled. */
function lastMatch(name, batRows, bowlRows) {
  const mine = (rows) => rows.filter((x) => x.name === name), no = (x) => Math.ceil(x.innings / 2), all = [...mine(batRows), ...mine(bowlRows)]; if (!all.length) return null;
  const matchNo = Math.max(...all.map(no)), b = mine(batRows).find((x) => no(x) === matchNo), w = mine(bowlRows).find((x) => no(x) === matchNo);
  return { matchNo, bat: b ? { runs: b.runs, balls: b.balls, out: !!b.out } : null, bowl: w ? { wickets: w.wickets, runs: w.runs, balls: w.balls } : null };
}

/* Ratings run from 1 to 1000. Totals are divided by innings + 4, so a player has to keep doing it: one big day is not enough. */
const PLAYERS = new Map(), learn = () => { PLAYERS.clear(); for (const t of TEAMS) for (const { name } of squadOf(t)) PLAYERS.set(name, t); }; learn(); onContent.push(learn);
const n = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
const rated = (v, k) => Math.max(1, Math.round(1000 * (1 - Math.exp(-v / k))));
const NATIONS = new Set(SERIES.filter((s) => !s.hasTable).flatMap((s) => s.teams));
/** National sides only. 100 is an even record; every win pulls the rating up and every loss pulls it down. */
function teamRanks(results, women) {
  const by = new Map([...NATIONS].filter((t) => t.women === women).map((t) => [t.name, { t, played: 0, won: 0, lost: 0 }]));
  for (const res of results) { const w = winnerIdx(res); res.teams.forEach((x, i) => { const s = by.get(x.name); if (!s) return; s.played++; if (w === i) s.won++; else if (w >= 0) s.lost++; }); }
  return [...by.values()].filter((s) => s.played).map(({ t, played, won, lost }) => ({ name: t.name, slug: t.slug, rating: Math.round(100 + (100 * (won - lost)) / (played + 4)), note: `Won ${won} of ${played}` }))
    .sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name)).map((x, i) => ({ rank: i + 1, ...x }));
}
export function rankings(batRows, bowlRows, results = []) {
  const sum = (rows, keys) => { const by = new Map(); for (const x of rows) { const t = by.get(x.name) ?? by.set(x.name, { innings: 0, ...Object.fromEntries(keys.map((k) => [k, 0])) }).get(x.name); t.innings++; for (const k of keys) t[k] += x[k]; } return by; };
  const bat = sum(batRows, ['runs', 'balls']), bowl = sum(bowlRows, ['runs', 'balls', 'wickets']);
  const order = (list) => list.sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name)).map((x, i) => ({ rank: i + 1, ...x }));
  const side = (women) => {
    const pick = (by, f) => [...by].filter(([n]) => PLAYERS.get(n)?.women === women).map(([name, t]) => ({ name, team: PLAYERS.get(name).name, ...f(t) }));
    const batting = order(pick(bat, (t) => ({ rating: rated((t.runs / (t.innings + 4)) * (0.6 + 0.4 * (t.balls ? t.runs / t.balls / 1.5 : 0)), 14), note: `${n(t.runs, 'run')} in ${t.innings} innings` })).filter((x) => bat.get(x.name).runs > 0));
    const bowling = order(pick(bowl, (t) => ({ rating: rated((t.wickets * 10 + Math.max(0, t.balls * 1.6 - t.runs)) / (t.innings + 4), 10), note: `${n(t.wickets, 'wicket')} in ${t.innings} innings` })).filter((x) => bowl.get(x.name).wickets > 0));
    const balls = new Map(bowling.map((x) => [x.name, x]));
    const allRounders = order(batting.filter((x) => balls.has(x.name)).map((x) => ({ name: x.name, team: x.team, rating: Math.max(1, Math.round(Math.sqrt(x.rating * balls.get(x.name).rating))), note: `${n(bat.get(x.name).runs, 'run')}, ${n(bowl.get(x.name).wickets, 'wicket')}` })));
    return { teams: teamRanks(results, women), batting, bowling, allRounders };
  };
  return { men: side(false), women: side(true) };
}

/** Who is doing best in the last 20 matches. results: newest first. */
export function trending(batRows, bowlRows, results, limit = 5) {
  const last = results.slice(0, 20), from = last.length ? last.at(-1).matchNo * 2 - 1 : Infinity, by = new Map(), sides = new Map();
  const at = (name) => by.get(name) ?? by.set(name, { runs: 0, wickets: 0 }).get(name);
  for (const x of batRows) if (x.innings >= from) at(x.name).runs += x.runs;
  for (const x of bowlRows) if (x.innings >= from) at(x.name).wickets += x.wickets;
  for (const res of last) { const w = winnerIdx(res); res.teams.forEach((t, i) => { const s = sides.get(t.name) ?? sides.set(t.name, { won: 0, played: 0 }).get(t.name); s.played++; if (w === i) s.won++; }); }
  const score = ([, t]) => t.runs + t.wickets * 20;
  return {
    players: [...by].filter(([name, t]) => PLAYERS.has(name) && score([name, t]) > 0).sort((a, b) => score(b) - score(a) || a[0].localeCompare(b[0])).slice(0, limit).map(([id, t]) => ({ id, note: `${[t.runs ? n(t.runs, 'run') : null, t.wickets ? n(t.wickets, 'wicket') : null].filter(Boolean).join(', ')} lately` })),
    teams: [...sides].filter(([name, t]) => t.won > 0 && t.played > 1 && teamByName(name)).sort(([x, a], [y, b]) => b.won / b.played - a.won / a.played || b.won - a.won || x.localeCompare(y)).slice(0, limit).map(([name, t]) => ({ id: teamByName(name).slug, note: `Won ${t.won} of last ${t.played}` })),
  };
}

/** The tour being played now. A tour has a fixed number of matches and is played again later, so only the newest set counts. results: newest first. */
/** The finished matches of the series that match `no` belongs to. results: newest first; waiting: how many of its matches come before `no` but are not finished. */
export function seriesAround(no, results, of, waiting = 0) {
  const at = results.filter((r) => r.matchNo < no).length + waiting, from = Math.floor(at / of) * of, end = results.length - from;
  return end <= 0 ? [] : results.slice(Math.max(0, end - of), end);
}
export function tourScore(teams, results, of) {
  const played = results.length ? results.length % of || of : 0, won = [0, 0]; let tied = 0;
  for (const res of results.slice(0, played)) { const w = winnerIdx(res); if (w < 0) tied++; else won[teams.findIndex((t) => t.name === res.teams[w].name)]++; }
  const [a, b] = won, top = teams[a >= b ? 0 : 1]?.short, hi = Math.max(a, b), lo = Math.min(a, b), gap = hi - lo, done = played === of;
  const line = !played ? 'No matches played yet' : done ? (gap ? `${top} won the series ${hi}–${lo}` : `Series drawn ${a}–${b}`) : gap ? `${top} lead by ${gap} match${gap === 1 ? '' : 'es'}` : `Series level at ${a}–${b}`;
  return { won, played, of, line };
}

export function playerProfile(name, batRows, bowlRows) {
  const team = teamOfPlayer(name); if (!team) return null;
  const me = squadOf(team).find((x) => x.name === name);
  return { name, team: team.name, teamSlug: team.slug, logo: team.logo, role: me.role, captain: me.captain, keeper: me.keeper, batting: battingTotals(batRows, name), bowling: bowlingTotals(bowlRows, name),
    last: lastMatch(name, batRows, bowlRows),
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
    headToHead: [...h2h.values()].sort((a, b) => b.played - a.played), squad: squadOf(team) };
}

/** Record lists for one series. Rows are already limited to that series. Rates need a minimum sample so a two-ball cameo cannot top a list. */
export function records(batRows, bowlRows, results, limit = 10) {
  const batters = [...new Set(batRows.map((x) => x.name))].map((n) => {
    const mine = batRows.filter((x) => x.name === n);
    return named(n, { ...battingTotals(batRows, n), hundreds: mine.filter((x) => x.runs >= 100).length, fifties: mine.filter((x) => x.runs >= 50 && x.runs < 100).length });
  });
  const bowlers = [...new Set(bowlRows.map((x) => x.name))].map((n) => named(n, { ...bowlingTotals(bowlRows, n), five: bowlRows.filter((x) => x.name === n && x.wickets >= 5).length }));
  const inns = (n) => `${n} inns`, overs = (b) => `${Math.floor(b / 6)}.${b % 6} overs`;
  const list = (key, group, title, rows, value, note, order, keep = () => true, rule = null) => ({ key, group, title, rule,
    rows: rows.filter(keep).sort(order).slice(0, limit).map((x) => ({ name: x.name, team: x.team, value: String(value(x)), note: note(x) })) });
  const most = (key, group, title, rows, f, note) => list(key, group, title, rows, (x) => x[f], note, (a, b) => b[f] - a[f] || b.runs - a.runs, (x) => x[f] > 0);
  const scores = batRows.map((x) => named(x.name, x)), spells = bowlRows.map((x) => named(x.name, x));
  const sides = results.flatMap((m) => m.teams.map((t, i) => ({ name: t.name, team: null, runs: t.runs, wickets: t.wickets, overs: t.overs, against: m.teams[1 - i].name, matchNo: m.matchNo })));
  return [
    most('runs', 'Batting', 'Most runs', batters, 'runs', (x) => `${inns(x.innings)} · SR ${x.strikeRate.toFixed(1)}`),
    list('highest', 'Batting', 'Highest score', scores, (x) => `${x.runs}${x.out ? '' : '*'}`, (x) => `${x.balls} balls · Match ${Math.ceil(x.innings / 2)}`, (a, b) => b.runs - a.runs || a.balls - b.balls, (x) => x.runs > 0),
    most('hundreds', 'Batting', 'Most hundreds', batters, 'hundreds', (x) => `${x.runs} runs`),
    most('fifties', 'Batting', 'Most fifties', batters, 'fifties', (x) => `${x.runs} runs`),
    most('fours', 'Batting', 'Most fours', batters, 'fours', (x) => `${x.runs} runs`),
    most('sixes', 'Batting', 'Most sixes', batters, 'sixes', (x) => `${x.runs} runs`),
    list('strikeRate', 'Batting', 'Best strike rate', batters, (x) => x.strikeRate.toFixed(1), (x) => `${x.runs} off ${x.balls}`, (a, b) => b.strikeRate - a.strikeRate, (x) => x.balls >= 20, 'At least 20 balls faced'),
    list('average', 'Batting', 'Best batting average', batters, (x) => x.average.toFixed(1), (x) => `${x.runs} runs`, (a, b) => b.average - a.average, (x) => x.innings >= 3 && x.average != null, 'At least 3 innings'),
    most('wickets', 'Bowling', 'Most wickets', bowlers, 'wickets', (x) => `${overs(x.balls)} · econ ${x.economy.toFixed(2)}`),
    list('bestBowling', 'Bowling', 'Best bowling figures', spells, (x) => `${x.wickets}/${x.runs}`, (x) => `${overs(x.balls)} · Match ${Math.ceil(x.innings / 2)}`, (a, b) => b.wickets - a.wickets || a.runs - b.runs, (x) => x.wickets > 0),
    list('economy', 'Bowling', 'Best economy', bowlers, (x) => x.economy.toFixed(2), (x) => `${x.wickets} wkts · ${overs(x.balls)}`, (a, b) => a.economy - b.economy || b.balls - a.balls, (x) => x.balls >= 12, 'At least 2 overs bowled'),
    list('bowlingStrikeRate', 'Bowling', 'Best bowling strike rate', bowlers, (x) => (x.balls / x.wickets).toFixed(1), (x) => `${x.wickets} wkts`, (a, b) => a.balls / a.wickets - b.balls / b.wickets, (x) => x.wickets >= 3, 'At least 3 wickets'),
    most('five', 'Bowling', 'Most 5-wicket hauls', bowlers, 'five', (x) => `${x.wickets} wkts`),
    list('totals', 'Team', 'Highest team totals', sides, (x) => `${x.runs}/${x.wickets}`, (x) => `v ${x.against} · Match ${x.matchNo}`, (a, b) => b.runs - a.runs || a.wickets - b.wickets, (x) => x.runs > 0),
  ].map((c) => (c.key === 'five' ? { ...c, key: 'fiveWickets' } : c));
}
