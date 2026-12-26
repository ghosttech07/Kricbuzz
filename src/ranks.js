// The rankings page: countries and players in ODI, T20I and Test. Every figure is made up for the demo.
// Each side and player starts from a fixed record that shifts a little every week. The T20I lists also move with the matches played in the app.
import { TEAMS, squadOf, seedText, mulberry32 } from './game.js';
import { rankings } from './stats.js';

export const FORMATS = { men: ['odi', 't20i', 'test'], women: ['odi', 't20i'] };
const WEEK = 604800000, LATEST = 10, KEEP = 30, TOP = 20;
// flag, name, then the starting rating in each format (0: does not play it)
const MEN = [['india', 'India', 117, 262, 113], ['australia', 'Australia', 112, 257, 121], ['south-africa', 'South Africa', 107, 246, 116], ['new-zealand', 'New Zealand', 109, 248, 102], ['pakistan', 'Pakistan', 103, 239, 86], ['england', 'England', 99, 253, 107],
  ['sri-lanka', 'Sri Lanka', 97, 230, 85], ['afghanistan', 'Afghanistan', 93, 224, 41], ['bangladesh', 'Bangladesh', 83, 221, 64], ['west-indies', 'West Indies', 80, 234, 73], ['ireland', 'Ireland', 61, 200, 27], ['zimbabwe', 'Zimbabwe', 54, 197, 16],
  ['scotland', 'Scotland', 48, 187, 0], ['netherlands', 'Netherlands', 45, 184, 0], ['usa', 'USA', 40, 179, 0], ['nepal', 'Nepal', 35, 176, 0], ['oman', 'Oman', 32, 166, 0], ['namibia', 'Namibia', 30, 172, 0], ['uae', 'UAE', 26, 170, 0], ['canada', 'Canada', 22, 151, 0]];
const WOMEN = [['australia', 'Australia', 161, 291], ['india', 'India', 128, 268], ['england', 'England', 125, 277], ['south-africa', 'South Africa', 101, 246], ['new-zealand', 'New Zealand', 97, 252], ['sri-lanka', 'Sri Lanka', 87, 233], ['west-indies', 'West Indies', 74, 238], ['pakistan', 'Pakistan', 77, 220],
  ['bangladesh', 'Bangladesh', 72, 197], ['ireland', 'Ireland', 58, 201], ['thailand', 'Thailand', 52, 172], ['scotland', 'Scotland', 47, 178], ['netherlands', 'Netherlands', 38, 150], ['papua-new-guinea', 'Papua New Guinea', 33, 146], ['zimbabwe', 'Zimbabwe', 29, 142], ['usa', 'USA', 25, 136], ['uae', 'UAE', 21, 139], ['namibia', 'Namibia', 17, 131], ['nepal', 'Nepal', 14, 127], ['uganda', 'Uganda', 11, 124]];
const sideOf = (women) => ([flag, plain, odi, t20i, test = 0]) => { const name = women ? `${plain} Women` : plain; return { flag, name, slug: TEAMS.find((t) => t.name === name)?.slug ?? null, start: { odi, t20i, test } }; };
export const NATIONS = { men: MEN.map(sideOf(false)), women: WOMEN.map(sideOf(true)) };

const roll = (key) => mulberry32(seedText(key))(), whole = (v) => Math.min(1000, Math.max(1, Math.round(v)));
/** A small shift, different each week, up or down by at most `by`. */
const drift = (key, week, by) => (roll(`${key}|${week}`) * 2 - 1) * by;
const inOrder = (list) => list.sort((a, b) => b.exact - a.exact || a.name.localeCompare(b.name)).map(({ exact, ...x }, i) => ({ ...x, rank: i + 1 }));

function teams(side, f, results, week) {
  const start = new Map(NATIONS[side].filter((n) => n.start[f]).map((n) => [n.name, n.start[f] + drift(`${n.name}|${f}`, week, 1.5)])), played = new Map();
  if (f === 't20i') for (const { teams: [a, b] } of results) { // newest first. A win is worth the other side's rating plus 50, a loss its rating less 50
    if (!start.has(a.name) || !start.has(b.name)) continue;
    for (const [me, other] of [[a, b], [b, a]]) { const l = played.get(me.name) ?? played.set(me.name, []).get(me.name); if (l.length < KEEP) l.push(start.get(other.name) + 50 * Math.sign(me.runs - other.runs)); }
  }
  return inOrder(NATIONS[side].filter((n) => start.has(n.name)).map(({ flag, name, slug }) => {
    const extra = played.get(name) ?? [], before = 24 + Math.floor(roll(`${name}|${f}|n`) * 22), matches = before + extra.length, points = Math.round(start.get(name) * before + extra.reduce((n, x) => n + x, 0));
    return { name, flag, slug, matches, points, rating: Math.round(points / matches), exact: points / matches };
  }));
}

/* where a player starts, by place in the side: openers and the top order bat best, places 7 to 11 bowl best, the all-rounder does both */
const BAT = [700, 670, 690, 650, 600, 560, 260, 190, 170, 130, 90], BOWL = [40, 60, 120, 150, 0, 540, 680, 660, 640, 610, 590];
function players(side, f, form, week) {
  const found = NATIONS[side].flatMap((n) => { const t = TEAMS.find((x) => x.slug === n.slug); return t ? squadOf(t).map((p, i) => ({ p, i, t, n })) : []; });
  const now = (kind) => new Map((f === 't20i' ? form[side][kind] : []).map((x) => [x.name, x]));
  const rate = (from, kind) => { const seen = now(kind); return new Map(found.map(({ p, i, t }) => {
    const key = `${t.slug}|${i}|${f}|${kind}`, at = from[i] ?? (/bowler|spinner/i.test(p.role) === (kind === 'bowling') ? 420 : 120); // a player the admin added starts lower
    const start = at ? at + (roll(key) - 0.5) * 220 + drift(key, week, 14) : 0, mine = seen.get(p.name), share = mine ? 0.5 * mine.innings / (mine.innings + 12) : 0;
    return [p.name, start * (1 - share) + (mine?.rating ?? 0) * share];
  })); };
  const bat = rate(BAT, 'batting'), bowl = rate(BOWL, 'bowling');
  const list = (of) => inOrder(found.map(({ p, t, n }) => ({ name: p.name, team: t.name, flag: n.flag, exact: of(p.name) })).filter((x) => x.exact >= 1).map((x) => ({ ...x, rating: whole(x.exact) })));
  return { batting: list((n) => bat.get(n)), bowling: list((n) => bowl.get(n)), allRounders: list((n) => (bat.get(n) * bowl.get(n)) / 1000) };
}

function once(bat, bowl, results, week) {
  const form = rankings(bat, bowl);
  return Object.fromEntries(Object.entries(FORMATS).map(([side, formats]) => [side, Object.fromEntries(formats.map((f) => [f, { teams: teams(side, f, results, week), ...players(side, f, form, week) }]))]));
}
/** Every list in full, best first. `move` is how many places someone gained since the last update: a week ago, or ten matches ago for T20I. results: newest first. */
export function allRankings(bat, bowl, results, now) {
  const week = Math.floor(now / WEEK), last = (results[0]?.matchNo ?? 0) - LATEST, old = (x) => x.innings <= last * 2;
  const out = once(bat, bowl, results, week), was = once(bat.filter(old), bowl.filter(old), results.filter((r) => r.matchNo <= last), week - 1);
  for (const [side, formats] of Object.entries(out)) for (const [f, lists] of Object.entries(formats)) for (const [k, list] of Object.entries(lists)) { const at = new Map(was[side][f][k].map((x) => [x.name, x.rank])); for (const x of list) x.move = (at.get(x.name) ?? x.rank) - x.rank; }
  return out;
}
/** The points the admin set take the place of the worked-out ones. Keys: men.teams for T20I (the first ones made), men.teams.odi for the rest. */
export const rankKey = (side, kind, f) => (f === 't20i' ? `${side}.${kind}` : `${side}.${kind}.${f}`);
export function withOwn(all, own) {
  for (const [key, points] of Object.entries(own)) {
    const [side, kind, f = 't20i'] = key.split('.'), list = all[side]?.[f]?.[kind]; if (!list) continue;
    all[side][f][kind] = inOrder(list.map((x) => { const set = Object.hasOwn(points, x.name) ? points[x.name] : null; return { ...x, ...(set === null ? {} : { rating: set, set: true, ...(x.matches ? { points: set * x.matches } : {}) }), exact: set ?? (x.matches ? x.points / x.matches : x.rating) }; }));
  }
  return all;
}
export const topOf = (all) => Object.fromEntries(Object.entries(all).map(([side, formats]) => [side, Object.fromEntries(Object.entries(formats).map(([f, lists]) => [f, Object.fromEntries(Object.entries(lists).map(([k, l]) => [k, l.slice(0, TOP)]))]))]));
