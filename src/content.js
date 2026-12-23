// What the admin changed besides the schedule: extra series, player lists, own news, ranking points, report texts, and the parts of the app that are off.
// One JSON value in the database, so it is in the backup and every instance reads the same one.
import { registerContent, seriesBySlug, calendar, seriesOn, slugOf, TEAMS, VENUES, TEST_SERIES } from './game.js';

/** The parts of the app that can be switched off, and the requests that stop with them. */
export const SECTIONS = {
  news: { name: 'News', path: /^\/news/ },
  play: { name: 'Predictions and leaderboard', path: /^\/matches\/[^/]+\/(predictions|leaderboard)/ },
  chat: { name: 'Fan chat', path: /^\/matches\/[^/]+\/chat/ },
  ask: { name: 'Ask AI', path: /^\/matches\/[^/]+\/ask/ },
  tickets: { name: 'Ticket booking', path: /^\/matches\/[^/]+\/events\/[^/]+\/tickets/ },
  rankings: { name: 'ICC rankings', path: /^\/rankings/ },
  tests: { name: 'Test matches', path: /^\/tests/ },
  recap: { name: 'AI match recap', path: /^\/matches\/[^/]+\/events\/[^/]+\/recap/ },
  voice: { name: 'AI match summary with voice', path: /^\/matches\/[^/]+\/events\/[^/]+\/summary/ },
};
const EMPTY = { series: [], off: [], squads: {}, news: [], hiddenNews: [], hidden: [], ranks: {}, reports: {} }, DAY = 86400000;
const bad = (message, status = 400, code = 'invalid') => { throw Object.assign(new Error(message), { status, code }); };
const words = (v, min, max, what) => { const t = typeof v === 'string' ? v.trim().replace(/[^\S\n]+/g, ' ') : ''; if (t.length < min || t.length > max) bad(`${what} needs ${min} to ${max} characters`); return t; };
export const HOSTS = [...new Set(VENUES.map((v) => v.country))].sort();

export function createContent(store) {
  let raw, data, shown;
  const load = () => {
    const r = store.getMeta('content'); if (data && r === raw) return data;
    raw = r; data = { ...structuredClone(EMPTY), ...JSON.parse(r ?? '{}') };
    const now = JSON.stringify([data.series, data.off, data.squads]); if (now !== shown) { shown = now; registerContent(data); }
    return data;
  };
  const save = (fn) => { store.tx(() => { const next = structuredClone(load()); fn(next); store.setMeta('content', JSON.stringify(next)); store.touch(); }); return load(); };
  load();
  return {
    load, save,
    /** What the browser needs. Never the rest: it is read by everyone. */
    open: () => { const { series, off, squads, hidden } = load(); return { series, off, squads, hidden }; },
    closed: (path) => Object.entries(SECTIONS).find(([k, s]) => s.path.test(path) && load().hidden.includes(k))?.[1] ?? null,
    addSeries(b, now) {
      const name = words(b.name, 3, 40, 'The name'); if (!/^[\p{L}\p{N}][\p{L}\p{N} '&.-]*$/u.test(name) || name.toLowerCase() === 'international t20') bad('Use letters and numbers in the name');
      const slug = slugOf(name); if (slug.length < 3 || slug.startsWith('one-off-')) bad('Choose another name');
      if (seriesBySlug(slug) || TEST_SERIES.some((s) => s.slug === slug)) bad('There is already a series with that name', 409, 'taken');
      if (!HOSTS.includes(b.host)) bad('Choose a host country from the list');
      const teams = Array.isArray(b.teams) ? b.teams.map((s) => TEAMS.find((t) => t.slug === s)) : [];
      if (teams.length < 2 || teams.length > 16 || teams.includes(undefined) || new Set(teams).size !== teams.length) bad('Choose 2 to 16 different teams');
      if (new Set(teams.map((t) => t.women)).size > 1) bad('Choose only men’s teams or only women’s teams');
      const at = (v) => (/^\d{4}-\d\d-\d\d$/.test(v ?? '') ? Date.parse(`${v}T00:00:00Z`) : NaN), start = at(b.start), end = at(b.end) + DAY - 1;
      if (!(start <= end)) bad('Choose a first day, and a last day that is not before it'); if (end < now) bad('The last day is already over'); if (end - now > 730 * DAY || end - start > 366 * DAY) bad('Choose dates within the next two years');
      if (load().series.length >= 40) bad('That is the most series you can add', 409, 'full');
      save((d) => { d.series.push({ slug, name, host: b.host, teams: teams.map((t) => t.slug), start, end }); }); return seriesBySlug(slug);
    },
    seriesOff(slug, off, now) {
      const s = seriesBySlug(slug); if (!s || slug.startsWith('one-off-')) bad('Unknown series', 404, 'not_found');
      const on = seriesOn(now).map((x) => x.slug); if (off && on.length === 1 && on[0] === slug) bad('This is the only series being played. Add another one first', 409, 'last');
      save((d) => { d.off = d.off.filter((x) => x !== slug); if (off) d.off.push(slug); }); return s;
    },
    setSquad(slug, players) {
      const t = TEAMS.find((x) => x.slug === slug); if (!t) bad('Unknown team', 404, 'not_found');
      if (!Array.isArray(players) || players.length !== 11) bad('A team needs 11 players');
      const next = players.map((p) => words(p, 3, 30, 'A player name')); if (!next.every((n) => /^\p{L}[\p{L}\p{M} .'’-]*$/u.test(n))) bad('Use letters only in player names');
      const others = new Map(TEAMS.flatMap((x) => x.players.map((n, i) => [n.toLowerCase(), `${x.slug}${i}`])));
      next.forEach((n, i) => { const o = others.get(n.toLowerCase()); if ((o && o !== `${slug}${i}`) || next.findIndex((x) => x.toLowerCase() === n.toLowerCase()) !== i) bad(`${n} is already in a team`); });
      const changed = t.players.map((old, i) => [old, next[i]]).filter(([a, b]) => a !== b); if (!changed.length) return t;
      save((d) => { // the new name takes over the record, so old scorecards and tables still add up
        for (const [from, to] of changed) { store.renamePlayer(from, to); for (const list of Object.values(d.ranks)) if (from in list) { list[to] = list[from]; delete list[from]; } }
        d.squads[slug] = next;
      });
      return t;
    },
    addNews(b, now) { const p = { id: `post-${now.toString(36)}`, title: words(b.title, 5, 120, 'The headline'), summary: words(b.summary, 10, 1200, 'The story'), ts: now }; save((d) => { d.news = [p, ...d.news].slice(0, 50); }); return p; },
    editNews(id, b) { const title = words(b.title, 5, 120, 'The headline'), summary = words(b.summary, 10, 1200, 'The story'); if (!load().news.some((x) => x.id === id)) bad('That story is already gone', 404, 'not_found'); save((d) => { Object.assign(d.news.find((x) => x.id === id), { title, summary }); }); },
    cutNews(id) { if (!load().news.some((x) => x.id === id)) bad('That story is already gone', 404, 'not_found'); save((d) => { d.news = d.news.filter((x) => x.id !== id); }); },
    hideNews(id, hidden) { if (typeof hidden !== 'boolean' || !/^[a-z]+-[a-z0-9-]{1,60}$/.test(id)) bad('Unknown story'); save((d) => { d.hiddenNews = d.hiddenNews.filter((x) => x !== id); if (hidden) d.hiddenNews = [...d.hiddenNews, id].slice(-200); }); },
    setSection(k, on) { if (!Object.hasOwn(SECTIONS, k)) bad('Unknown part of the app', 404, 'not_found'); if (typeof on !== 'boolean') bad('Send on as true or false'); save((d) => { d.hidden = d.hidden.filter((x) => x !== k); if (!on) d.hidden.push(k); }); },
    setRank(key, name, rating) { if (rating !== null && !(Number.isInteger(rating) && rating >= 1 && rating <= 1000)) bad('Points go from 1 to 1000'); save((d) => { const list = (d.ranks[key] ??= {}); if (rating === null) delete list[name]; else list[name] = rating; if (!Object.keys(list).length) delete d.ranks[key]; }); },
    setReport(no, kind, text) { save((d) => { if (text === null) delete d.reports[`${no}:${kind}`]; else d.reports[`${no}:${kind}`] = words(text, 20, 3000, 'The text'); }); },
    report: (no, kind) => load().reports[`${no}:${kind}`] ?? null,
    /** The series that are on this year or next, for the admin's list. */
    seriesList(now) {
      const y = new Date(now).getUTCFullYear(), { series, off } = load(), mine = new Set(series.map((s) => s.slug)), all = [y - 1, y, y + 1].flatMap((v) => calendar(v, true)).filter((x) => x.end >= now);
      return all.filter((x, i) => all.findIndex((o) => o.slug === x.slug) === i).map((x) => ({ slug: x.slug, name: seriesBySlug(x.slug).name, teams: seriesBySlug(x.slug).teams.length, start: x.start, end: x.end, on: x.start - (x.early ?? 0) <= now, yours: mine.has(x.slug), off: off.includes(x.slug) }));
    },
  };
}
