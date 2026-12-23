// Points tables of earlier seasons. The app has no record of them, so each is a simulated season: the league's own fixtures, always with the same results.
import { onContent, calendar, seasonFixtures, mulberry32, seedText } from './game.js';
import { playMatch } from './venue.js';
import { standings } from './stats.js';

const label = (x) => { const a = new Date(x.start).getUTCFullYear(), b = new Date(x.end).getUTCFullYear(); return a === b ? `${a}` : `${a}/${String(b).slice(2)}`; };
const CACHE = new Map(); onContent.push(() => CACHE.clear());
/** The season being played, or the last one played, and the three before it. */
export function seasonsOf(slug, now, oversLimit = 5) {
  const y = new Date(now).getUTCFullYear(), all = [y - 5, y - 4, y - 3, y - 2, y - 1, y].map((v) => calendar(v).find((x) => x.slug === slug)).filter((x) => x && x.start <= now).slice(-4).reverse();
  return { season: all[0] ? label(all[0]) : '', past: all.slice(1).map((x) => {
    const season = label(x), key = `${slug}|${season}|${oversLimit}`;
    if (!CACHE.has(key)) {
      const rng = mulberry32(seedText(key)), res = seasonFixtures([slug]).map(({ teams: [a, b] }) => { const m = playMatch(a, b, rng, oversLimit); return { competition: slug, teams: [m.line(m.i1, m.first), m.line(m.i2, m.second)] }; }).reverse();
      CACHE.set(key, standings(res, oversLimit)[0].rows);
    }
    return { season, table: CACHE.get(key) };
  }) };
}
