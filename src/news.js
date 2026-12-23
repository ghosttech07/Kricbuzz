// Cricket stories written from the simulated match data. No outside facts: every line below is read off a result or a ground record.
import { venueRecords } from './venue.js';

export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : w === 'six' ? 'es' : 's'}`;
const cap = (s, n = 118) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);

function resultStory(r) {
  const [a, b] = r.teams, win = a.runs > b.runs ? a : b.runs > a.runs ? b : null, lose = win === a ? b : a;
  const runMargin = a.runs > b.runs ? a.runs - b.runs : 0, wktMargin = b.runs > a.runs ? 10 - b.wickets : 0;
  let title;
  if (!win) title = `${a.name} and ${b.name} finish level in a tie`;
  else if ((runMargin && runMargin <= 5) || (wktMargin && wktMargin <= 1)) title = `Thriller: ${win.name} edge ${lose.name} in ${r.competition}`;
  else if (runMargin >= 25 || wktMargin >= 8) title = `${win.name} cruise past ${lose.name}`;
  else title = `${win.name} beat ${lose.name} in ${r.competition}`;
  const bits = [`${r.result} at ${r.venue.name}, ${r.venue.city}.`, `${a.name} ${a.runs}/${a.wickets} (${a.overs}), ${b.name} ${b.runs}/${b.wickets} (${b.overs}).`];
  if (r.top?.bat) bits.push(`Top score: ${r.top.bat.name}, ${r.top.bat.runs} off ${r.top.bat.balls}.`);
  if (r.top?.bowl && r.top.bowl.wickets) bits.push(`Best bowling: ${r.top.bowl.name}, ${r.top.bowl.wickets}/${r.top.bowl.runs}.`);
  return { id: `result-${r.matchNo}`, kind: 'result', tag: 'Result', title: cap(title), summary: bits.join(' '), matchNo: r.matchNo, teams: r.teams.map((t) => t.name), competition: r.competition };
}
function featureStory(r) {
  const x = r.top?.bat; if (!x || x.runs < 15) return null;
  return { id: `feature-${r.matchNo}`, kind: 'feature', tag: 'Player of the match', title: cap(`${x.name} makes ${x.runs} off ${x.balls} at ${r.venue.name}`),
    summary: `${x.name} top-scored in the ${r.competition} match between ${r.teams[0].name} and ${r.teams[1].name}${x.fours || x.sixes ? `, with ${plural(x.fours, 'four')} and ${plural(x.sixes, 'six')}` : ''}. Strike rate ${x.balls ? ((x.runs / x.balls) * 100).toFixed(1) : '0.0'}.`,
    matchNo: r.matchNo, teams: r.teams.map((t) => t.name), competition: r.competition };
}
function previewStory(u) {
  const [a, b] = u.teams, v = u.venue, rec = venueRecords(v, u.rawTeams, u.overs).records;
  return { id: `preview-${u.matchNo}`, kind: 'preview', tag: 'Preview', title: cap(`Preview: ${a.name} v ${b.name} at ${v.name}`),
    summary: `${u.competition}, ${v.city}. The pitch is ${v.pitch.toLowerCase()}, and the ground holds ${v.capacity.toLocaleString('en-US')}. The highest total here is ${rec.highestTotal.runs}, and the toss decides who bats first.`,
    matchNo: u.matchNo, teams: u.teams.map((t) => t.name), competition: u.competition };
}
function recordStory(u) {
  const v = u.venue, r = venueRecords(v, u.rawTeams, u.overs), s = r.records, side = r.batFirstWins >= r.chaseWins ? 'Batting first' : 'Chasing';
  const wins = Math.max(r.batFirstWins, r.chaseWins);
  return { id: `record-${u.matchNo}`, kind: 'record', tag: 'Ground watch', title: cap(`${side} has the edge at ${v.name}`),
    summary: `${side} has won ${wins} of ${r.matches} matches here. The biggest chase is ${s.highestChase.runs} (${s.highestChase.team}), and the lowest total defended is ${s.lowestDefended.runs}. Average first-innings score: ${s.averageFirstInnings}.`,
    matchNo: u.matchNo, teams: u.teams.map((t) => t.name), competition: u.competition };
}
function liveStory(l) {
  return { id: `live-${l.matchNo}`, kind: 'live', tag: 'Live', title: cap(`${l.teams[0].name} v ${l.teams[1].name}: ${l.status}`), summary: `${l.competition} at ${l.venue.name}, ${l.venue.city}. Follow every ball in the match centre.`,
    matchNo: l.matchNo, teams: l.teams.map((t) => t.name), competition: l.competition };
}

/** results: newest first, each with an optional `top`; upcoming: next fixtures; live: the match in progress (optional). */
export function buildNews({ live, results, upcoming }) {
  const out = [];
  if (live) out.push(liveStory(live));
  const rs = results.slice(0, 6);
  rs.slice(0, 3).forEach((r, i) => { out.push(resultStory(r)); if (i === 0) { const f = featureStory(r); if (f) out.push(f); } });
  upcoming.slice(0, 3).forEach((u, i) => { out.push(previewStory(u)); if (i < 2) out.push(recordStory(u)); });
  rs.slice(3).forEach((r) => out.push(resultStory(r)));
  const f2 = rs[1] && featureStory(rs[1]); if (f2) out.push(f2);
  return out;
}
