// One real match, played back ball by ball. The record comes from Cricsheet (see data/README.md) and is never mixed with the simulated matches.
import { readFileSync } from 'node:fs';
import { TEAMS, tossText } from './game.js';

const KIND = { wides: 'wd', noballs: 'nb', byes: 'b', legbyes: 'lb' }, WORD = { wd: 'wide', b: 'bye', lb: 'leg bye' }, plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
/** One plain line for a ball, made only from its own record and the scores so far. */
function lineFor(b, batter) {
  const by = b.fielders.join(' and '), out = { caught: by === b.bowler ? `caught and bowled by ${b.bowler}` : `caught by ${by}, bowled by ${b.bowler}`, bowled: `bowled by ${b.bowler}`, lbw: `lbw to ${b.bowler}`, 'run out': `run out${by ? ` by ${by}` : ''}` }[b.wicketType] ?? b.wicketType;
  const what = b.wicket ? `Wicket. ${b.dismissed} is out, ${out}.` : b.extraType === 'nb' ? `No-ball${b.runs ? `, and ${plural(b.runs, 'run')} to ${b.batter}` : ''}.` : b.extraType ? `${plural(b.extras, WORD[b.extraType])}.`
    : b.runs === 4 ? `Four to ${b.batter}.` : b.runs === 6 ? `Six to ${b.batter}.` : b.runs ? `${plural(b.runs, 'run')} to ${b.batter}.` : 'No run.';
  const mark = [100, 50].find((n) => batter.runs >= n && batter.runs - b.runs < n), team = [200, 150, 100, 50].find((n) => b.score.runs >= n && b.score.runs - b.total < n);
  return [what, mark && `That is ${mark} for ${b.batter}, from ${batter.balls} balls.`, team && `${b.battingTeam} ${b.score.runs === team ? 'reach' : 'pass'} ${team}.`].filter(Boolean).join(' ');
}
export function fromCricsheet({ info, innings }) {
  const balls = [], order = innings.map((i) => i.team);
  innings.forEach((inn, k) => {
    let runs = 0, wickets = 0; const bat = new Map();
    for (const { over, deliveries } of inn.overs) {
      let legal = 0;
      for (const d of deliveries) {
        const [kind] = Object.keys(d.extras ?? {}), extraType = KIND[kind] ?? null, w = d.wickets?.[0], ok = !['wd', 'nb'].includes(extraType);
        runs += d.runs.total; wickets += w ? 1 : 0; const x = bat.get(d.batter) ?? { runs: 0, balls: 0 }; x.runs += d.runs.batter; if (extraType !== 'wd') x.balls++; bat.set(d.batter, x);
        const b = { seq: balls.length + 1, innings: k + 1, battingTeam: inn.team, over, ball: legal + 1, legal: ok, batter: d.batter, nonStriker: d.non_striker, bowler: d.bowler, runs: d.runs.batter, extras: d.runs.extras, extraType, total: d.runs.total,
          wicket: !!w, wicketType: w?.kind ?? null, dismissed: w?.player_out ?? null, fielders: (w?.fielders ?? []).map((f) => f.name).filter(Boolean), score: { runs, wickets } };
        balls.push({ ...b, commentary: lineFor(b, x) }); if (ok) legal++;
      }
    }
  });
  const teams = order.map((name) => { const t = TEAMS.find((x) => x.name === name); return { name, short: t.short, logo: t.logo, players: info.players[name] }; }), { winner, by } = info.outcome;
  return { id: 'real', real: true, title: `${info.event.name} ${info.season}, ${info.event.stage}`, date: info.dates[0], venue: { name: info.venue, city: info.city }, toss: tossText(info.toss), oversLimit: info.overs, target: innings[1].target.runs,
    result: `${winner} won by ${by.runs ? plural(by.runs, 'run') : plural(by.wickets, 'wicket')}`, playerOfMatch: info.player_of_match[0], teams, balls,
    source: { name: 'Cricsheet', url: 'https://cricsheet.org/', licence: 'Open Data Commons Attribution License 1.0', licenceUrl: 'https://opendatacommons.org/licenses/by/1.0/' } };
}
let kept;
export const realMatch = () => (kept ??= fromCricsheet(JSON.parse(readFileSync(new URL('../data/1415755.json', import.meta.url)))));
