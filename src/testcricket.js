// Test cricket: four innings over five days. Each Test is worked out from its name, so everyone sees the same match and nothing is stored.
// How much of it has been played depends only on the time: 90 overs a day, bowled between 04:00 and 16:00 UTC.
import { onContent, TEAMS, TEST_SERIES, testCalendar, venuesIn, mulberry32, seedText, caughtBy } from './game.js';
import { tourScore } from './stats.js';

const DAY = 86400000, HOUR = 3600000, PER_DAY = 540, FULL = PER_DAY * 5, FIRST_YEAR = 2020;
const PAIRS = [[6, 7], [8, 9], [10, 6], [7, 8], [9, 10]]; // two bowlers work together for ten overs
const RUNS = [[0, 700], [1, 190], [2, 42], [3, 8], [4, 55], [6, 5]], RUN_SUM = RUNS.reduce((n, [, w]) => n + w, 0);
const outChance = (i) => (i < 6 ? 1 / 70 : i < 8 ? 1 / 46 : 1 / 26);
const team = (slug) => TEAMS.find((t) => t.slug === slug), plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`, ov = (n) => `${Math.floor(n / 6)}.${n % 6}`;
const nth = (n) => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`;

/** Splits 'the-ashes-2026-4' into its series, year and number, or null when there is no such Test. */
function parse(id) {
  const m = /^([a-z0-9-]+)-(\d{4})-(\d)$/.exec(id), s = m && TEST_SERIES.find((x) => x.slug === m[1]), year = Number(m?.[2]), n = Number(m?.[3]);
  return s && year >= FIRST_YEAR && year <= new Date().getUTCFullYear() + 2 && n >= 1 && n <= s.starts.length ? { s, year, n } : null;
}

const GAMES = new Map(); onContent.push(() => GAMES.clear());
function game(id) {
  if (GAMES.has(id)) return GAMES.get(id);
  const { s } = parse(id), rng = mulberry32(seedText(id)), home = team(s.home), away = team(s.away);
  const winner = rng() < 0.5 ? home : away, bats = rng() < 0.65, first = bats ? winner : winner === home ? away : home, second = first === home ? away : home;
  const total = new Map([[first, 0], [second, 0]]), innings = [], balls = []; let legal = 0, end = null;
  const play = (bat, bowl, target) => {
    const no = innings.length + 1, start = legal; let runs = 0, wkts = 0, on = 0, off = 1, next = 2, declared = false;
    innings.push({ bat, bowl, target }); const lead = () => total.get(bat) + runs - total.get(bowl);
    while (wkts < 10 && legal < FULL && !(target && runs >= target)) {
      const n = legal - start, over = Math.floor(n / 6), b = { innings: no, over, legal: true, runs: 0, extras: 0, type: null, batter: bat.players[on], bowler: bowl.players[PAIRS[Math.floor(over / 10) % 5][over % 2]], out: null }, x = rng();
      if (x < 0.008) Object.assign(b, { legal: false, extras: 1, type: x < 0.004 ? 'wd' : 'nb' });
      else if (rng() < outChance(on)) { const k = rng(); b.out = k < 0.6 ? 'caught' : k < 0.78 ? 'lbw' : 'bowled'; }
      else { let r = rng() * RUN_SUM; b.runs = RUNS.find(([, w]) => (r -= w) < 0)[0]; }
      balls.push(b); runs += b.runs + b.extras; if (b.legal) legal++;
      if (b.out) { wkts++; on = next++; } else if (b.runs % 2) [on, off] = [off, on];
      if (b.legal && (legal - start) % 6 === 0) {
        [on, off] = [off, on]; const left = FULL - legal;
        if ((no === 1 && runs >= 560) || (no === 3 && !target && ((lead() >= 300 && left <= 660) || lead() >= 460))) { declared = true; break; }
      }
    }
    total.set(bat, total.get(bat) + runs); Object.assign(innings.at(-1), { declared, wkts, runs, last: balls.length });
  };
  const T = (t) => total.get(t);
  play(first, second); if (legal < FULL) play(second, first);
  if (legal < FULL) {
    const follow = T(first) - T(second) >= 200 && FULL - legal > 900, [c, d] = follow ? [second, first] : [first, second]; play(c, d);
    if (legal < FULL) {
      if (T(c) < T(d)) end = [d, `${d.name} won by an innings and ${plural(T(d) - T(c), 'run')}`];
      else { const target = T(c) - T(d) + 1; play(d, c, target); const i = innings.at(-1);
        end = i.runs >= target ? [d, `${d.name} won by ${plural(10 - i.wkts, 'wicket')}`] : i.wkts < 10 ? null : i.runs === target - 1 ? [null, 'Match tied'] : [c, `${c.name} won by ${plural(target - 1 - i.runs, 'run')}`]; }
    }
  }
  const out = { home, away, innings, balls, legal, winner: end?.[0] ?? null, result: end?.[1] ?? 'Match drawn', toss: `${winner.name} won the toss and chose to ${bats ? 'bat' : 'bowl'} first` };
  if (GAMES.size > 60) GAMES.delete(GAMES.keys().next().value);
  GAMES.set(id, out); return out;
}

/** One innings as a scorecard, in the same shape as the T20 one. */
function cardOf(g, no, balls, closed) {
  const { bat, bowl, declared } = g.innings[no - 1], B = new Map(), W = new Map(), fall = [], ex = { wides: 0, noBalls: 0, total: 0 }; let runs = 0, legal = 0;
  const batter = (n) => B.get(n) ?? B.set(n, { name: n, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, how: null }).get(n);
  batter(bat.players[0]); batter(bat.players[1]); let over = null;
  const endOver = () => { if (over && over.legal === 6 && !over.runs) over.w.maidens++; };
  balls.forEach((b, i) => {
    const x = batter(b.batter), w = W.get(b.bowler) ?? W.set(b.bowler, { name: b.bowler, balls: 0, maidens: 0, runs: 0, wickets: 0 }).get(b.bowler), t = b.runs + b.extras;
    if (over?.no !== b.over) { endOver(); over = { no: b.over, w, legal: 0, runs: 0 }; }
    over.runs += t; if (b.legal) { over.legal++; legal++; w.balls++; x.balls++; }
    x.runs += b.runs; x.fours += b.runs === 4 ? 1 : 0; x.sixes += b.runs === 6 ? 1 : 0; w.runs += t; runs += t; ex.total += b.extras; if (b.type) ex[b.type === 'wd' ? 'wides' : 'noBalls']++;
    if (b.out) {
      w.wickets++; x.out = true; x.how = b.out === 'caught' ? caughtBy({ innings: no, seq: i, dismissed: b.batter, bowler: b.bowler }, bowl.players) : `${b.out === 'lbw' ? 'lbw b' : 'b'} ${b.bowler}`;
      fall.push({ runs, wicket: fall.length + 1, batter: b.batter, over: ov(legal) }); if (fall.length < 10) batter(bat.players[fall.length + 1]);
    }
  });
  endOver();
  const batting = [...B.values()].map((x) => ({ ...x, strikeRate: x.balls ? Math.round((x.runs / x.balls) * 1000) / 10 : 0 }));
  return { innings: no, battingTeam: bat.name, bowlingTeam: bowl.name, batting, yetToBat: bat.players.filter((n) => !B.has(n)), fallOfWickets: fall, extras: ex, total: { runs, wickets: fall.length, overs: ov(legal), balls: legal, declared: closed && declared },
    bowling: [...W.values()].map(({ balls: n, ...w }) => ({ ...w, overs: ov(n), economy: n ? Math.round((w.runs / n) * 60) / 10 : 0 })) };
}

/** A Test as it stands at a moment, or null when there is no such Test. */
export function testAt(id, now) {
  const p = parse(id); if (!p) return null;
  const { s, year, n } = p, start = Date.UTC(year, Number(s.starts[n - 1].slice(0, 2)) - 1, Number(s.starts[n - 1].slice(3))), grounds = venuesIn(s.host), boxing = s.starts[n - 1] === '12-26';
  const base = { id, slug: s.slug, series: s.name, year, n, of: s.starts.length, title: `${nth(n)} Test${boxing ? ', Boxing Day' : ''}`, venue: grounds[(n + 1) % grounds.length], start, end: start + 5 * DAY - 1 };
  const side = (t, scores = []) => ({ name: t.name, short: t.short, slug: t.slug, logo: t.logo, scores });
  if (now < start + 4 * HOUR) return { ...base, state: 'soon', day: null, teams: [side(team(s.home)), side(team(s.away))], line: null, winner: null, toss: null, innings: [] };
  const g = game(id), d = Math.min(4, Math.floor((now - start) / DAY)), hour = (now - start - d * DAY) / HOUR, played = Math.min(FULL, Math.floor((d + Math.max(0, Math.min(1, (hour - 4) / 12))) * PER_DAY)), done = played >= g.legal;
  let k = g.balls.length; if (!done) { let c = 0; k = g.balls.findIndex((b) => b.legal && ++c > played); }
  const shown = g.balls.slice(0, k), cards = []; let from = 0;
  g.innings.forEach((x, i) => { if (i === 0 || shown.length > from) cards.push(cardOf(g, i + 1, shown.slice(from, x.last), shown.length >= x.last)); from = x.last; });
  const cur = cards.at(-1), sum = (name) => cards.filter((c) => c.battingTeam === name).reduce((a, c) => a + c.total.runs, 0), text = ({ total: t }) => `${t.runs}${t.wickets === 10 ? '' : `/${t.wickets}`}${t.declared ? 'd' : ''}`;
  const first = g.innings[0].bat, order = [first, first === g.home ? g.away : g.home], { bat, bowl, target } = g.innings[cards.length - 1], gap = sum(bat.name) - sum(bowl.name);
  const line = done ? g.result : cards.length === 1 ? g.toss : target ? `${bat.name} need ${plural(target - cur.total.runs, 'run')} to win` : gap ? `${bat.name} ${gap > 0 ? 'lead' : 'trail'} by ${plural(Math.abs(gap), 'run')}` : 'Scores are level';
  return { ...base, state: done ? 'done' : 'live', day: done ? null : `${hour >= 16 ? 'Stumps, day' : hour < 4 ? 'Before play, day' : 'Day'} ${d + 1}`, batting: done ? null : bat.name,
    teams: order.map((t) => side(t, cards.filter((c) => c.battingTeam === t.name).map(text))), line, winner: done ? g.winner?.name ?? null : null, toss: g.toss, innings: cards };
}
const brief = ({ innings, ...m }) => ({ ...m, overs: innings.at(-1)?.total.overs ?? null });

/** One playing of a series: its Tests and the score between the two sides. */
export function testEdition(slug, year, now) {
  const s = TEST_SERIES.find((x) => x.slug === slug); if (!s || !parse(`${slug}-${year}-1`)) return null;
  const matches = s.starts.map((_, i) => brief(testAt(`${slug}-${year}-${i + 1}`, now))), teams = [team(s.home), team(s.away)].map(({ name, short, slug: sl, logo }) => ({ name, short, slug: sl, logo }));
  const done = matches.filter((m) => m.state === 'done').reverse(), pts = (m, t) => (m.winner === t.name ? 1 : 0);
  const tour = tourScore(teams, done.map((m) => ({ teams: teams.map((t) => ({ name: t.name, runs: pts(m, t) })) })), s.starts.length), { start, end } = testCalendar(year).find((x) => x.slug === slug);
  return { slug, name: s.name, year, start, end, teams, tour, matches, simulated: true };
}
/** Each series as it is now: the playing under way, starting within a month, or else the last one. */
export function testsNow(now) {
  const y = new Date(now).getUTCFullYear();
  return TEST_SERIES.map((s) => { const e = [y - 1, y, y + 1].map((v) => testCalendar(v).find((x) => x.slug === s.slug)).findLast((x) => x.start - now <= 30 * DAY); return testEdition(s.slug, e.year, now); }).sort((a, b) => b.start - a.start);
}
