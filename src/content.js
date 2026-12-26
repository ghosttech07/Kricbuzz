// What the admin changed besides the schedule: extra series, player lists, own news, ranking points, report texts, and the parts of the app that are off.
// One JSON value in the database, so it is in the backup and every instance reads the same one.
import { registerContent, seriesBySlug, calendar, seriesOn, slugOf, lineup, squadOf, PLAYER_ROLES, TEAMS, VENUES, TEST_SERIES, LOOK, readable } from './game.js';

/** The parts of the app that can be switched off, and the requests that stop with them. */
export const SECTIONS = {
  news: { name: 'News', path: /^\/news/ },
  play: { name: 'Predictions and leaderboard', path: /^\/matches\/[^/]+\/(predictions|leaderboard)/ },
  chat: { name: 'Fan chat', path: /^\/matches\/[^/]+\/chat/ },
  ask: { name: 'Ask AI', path: /^\/matches\/[^/]+\/ask/ },
  tickets: { name: 'Ticket booking', path: /^\/matches\/[^/]+\/events\/[^/]+\/tickets/ },
  rankings: { name: 'Rankings', path: /^\/rankings/ },
  tests: { name: 'Test matches', path: /^\/tests/ },
  real: { name: 'Real match', path: /^\/real-match/ },
  recap: { name: 'AI match recap', path: /^\/matches\/[^/]+\/events\/[^/]+\/recap/ },
  voice: { name: 'AI match summary with voice', path: /^\/matches\/[^/]+\/events\/[^/]+\/summary/ },
  /* features of the app itself: nothing on the server stops with them, except setting up two-factor */
  mic: { name: 'Voice questions', path: /^$/ }, lang: { name: 'Menu languages', path: /^$/ }, dark: { name: 'Dark theme', path: /^$/ }, twofa: { name: 'Two-factor sign-in', path: /^\/me\/2fa\/(start|enable)/ },
};
const EMPTY = { series: [], off: [], squads: {}, bench: {}, news: [], hiddenNews: [], hidden: [], ranks: {}, reports: {}, theme: null, notice: null, welcome: null, live: null, muted: [], part: {}, testers: [] }, DAY = 86400000;
export const SPEEDS = { slow: 1.16, normal: 1, fast: 0.4 }; // the wait between balls, against the usual 2.5 s. The assignment asks for a ball at least every 3 s, so slow is 2.9 s
const bad = (message, status = 400, code = 'invalid') => { throw Object.assign(new Error(message), { status, code }); };
const words = (v, min, max, what) => { const t = typeof v === 'string' ? v.trim().replace(/[^\S\n]+/g, ' ') : ''; if (t.length < min || t.length > max) bad(`${what} needs ${min} to ${max} characters`); return t; };
export const HOSTS = [...new Set(VENUES.map((v) => v.country))].sort();

const side = (slug) => TEAMS.find((x) => x.slug === slug) ?? bad('Unknown team', 404, 'not_found');
const roleOf = (r) => (PLAYER_ROLES.includes(r) ? r : bad('Choose what kind of player this is'));
/** A name nobody else has, in any team. `old` is the player being renamed. */
function playerName(v, old) {
  const n = words(v, 3, 30, 'A player name'), low = n.toLowerCase(); if (!/^\p{L}[\p{L}\p{M} .'’-]*$/u.test(n)) bad('Use letters only in player names');
  const at = TEAMS.find((t) => squadOf(t).some((p) => p.name !== old && p.name.toLowerCase() === low)); if (at) bad(`${n} is already in ${at.name}`); return n;
}

export function createContent(store) {
  const take = (d, t, i, name) => { // a new name in one of the first eleven places
    const from = t.players[i], list = [...t.players]; if (from === name) return; list[i] = name; d.squads[t.slug] = list; store.renamePlayer(from, name);
    for (const ranks of Object.values(d.ranks)) if (from in ranks) { ranks[name] = ranks[from]; delete ranks[from]; }
  };
  let raw, data, shown;
  const load = () => {
    const r = store.getMeta('content'); if (data && r === raw) return data;
    raw = r; data = { ...structuredClone(EMPTY), ...JSON.parse(r ?? '{}') };
    const now = JSON.stringify([data.series, data.off, data.squads, data.bench]); if (now !== shown) { shown = now; registerContent(data); }
    return data;
  };
  const save = (fn) => { store.tx(() => { const next = structuredClone(load()); fn(next); store.setMeta('content', JSON.stringify(next)); store.touch(); }); return load(); };
  load();
  return {
    load, save,
    /** What the browser needs. Never the rest: it is read by everyone. */
    open: () => { const { series, off, squads, bench, hidden, theme, notice, welcome, part } = load(); return { series, off, squads, bench, hidden, part, theme, notice: notice && (!notice.until || notice.until > Date.now()) ? notice : null, welcome, paused: load().live?.paused ?? false }; },
    closed: (path) => Object.entries(SECTIONS).find(([k, s]) => s.path.test(path) && load().hidden.includes(k))?.[1] ?? null,
    setTheme(b) {
      const color = b.color ?? LOOK.color, page = b.page ?? LOOK.page; if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) bad('Choose a colour'); if (typeof page !== 'string' || !Object.hasOwn(LOOK.pages, page)) bad('Choose a background from the list');
      const theme = { color: color.toLowerCase() === LOOK.color ? LOOK.color : readable(color), page }; save((d) => { d.theme = theme.color === LOOK.color && page === LOOK.page ? null : theme; }); return theme;
    },
    setNotice(b, now) {
      const text = words(b.text, 5, 160, 'The notice'); if (!['info', 'important'].includes(b.kind)) bad('Choose what kind of notice it is'); if (![0, 1, 24, 72, 168].includes(b.hours)) bad('Choose how long it stays');
      save((d) => { d.notice = { id: now.toString(36), text, kind: b.kind, until: b.hours ? now + b.hours * 3600000 : null }; });
    },
    setWelcome(b) { const title = words(b.title, 5, 70, 'The headline'), sub = words(b.sub, 5, 140, 'The line under it'); save((d) => { d.welcome = { title, sub }; }); },
    setLive(b) { if (typeof b.paused !== 'boolean' || typeof b.speed !== 'string' || !Object.hasOwn(SPEEDS, b.speed)) bad('Choose a speed from the list'); save((d) => { d.live = { paused: b.paused, speed: b.speed }; }); },
    clear(k) { if (!['theme', 'notice', 'welcome'].includes(k)) bad('Unknown setting'); save((d) => { d[k] = null; }); },
    run: () => load().live ?? { paused: false, speed: 'normal' },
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
    addPlayer(slug, b) {
      const t = side(slug), name = playerName(b.name), role = roleOf(b.role); if (squadOf(t).length >= 30) bad('A team can have up to 30 players', 409, 'full');
      save((d) => { (d.bench[slug] ??= []).push({ name, role }); }); return t;
    },
    /** One of the first eleven keeps the place and the record under the new name, so old scorecards still add up. */
    editPlayer(slug, old, b) {
      const t = side(slug), i = t.players.indexOf(old), added = t.bench.some((p) => p.name === old); if (i < 0 && !added) bad('That player is not in the team', 404, 'not_found');
      const name = playerName(b.name, old), role = added ? roleOf(b.role) : null; save((d) => { if (i >= 0) take(d, t, i, name); else Object.assign(d.bench[slug].find((p) => p.name === old), { name, role }); }); return t;
    },
    /** Matches need eleven, so when one of the first eleven goes, an added player takes that place. */
    cutPlayer(slug, name) {
      const t = side(slug), i = t.players.indexOf(name), added = t.bench.some((p) => p.name === name); if (i < 0 && !added) bad('That player is not in the team', 404, 'not_found');
      if (i < 0) { save((d) => { d.bench[slug] = d.bench[slug].filter((p) => p.name !== name); }); return null; }
      const next = t.bench.find((p) => p.role === lineup(t)[i].role) ?? t.bench[0]; if (!next) bad('A team needs at least 11 players. Add a new player first', 409, 'too_few');
      save((d) => { d.bench[slug] = d.bench[slug].filter((p) => p.name !== next.name); take(d, t, i, next.name); }); return next.name;
    },
    addNews(b, now) { const p = { id: `post-${now.toString(36)}`, title: words(b.title, 5, 120, 'The headline'), summary: words(b.summary, 10, 1200, 'The story'), ts: now }; save((d) => { d.news = [p, ...d.news].slice(0, 50); }); return p; },
    editNews(id, b) { const title = words(b.title, 5, 120, 'The headline'), summary = words(b.summary, 10, 1200, 'The story'); if (!load().news.some((x) => x.id === id)) bad('That story is already gone', 404, 'not_found'); save((d) => { Object.assign(d.news.find((x) => x.id === id), { title, summary }); }); },
    cutNews(id) { if (!load().news.some((x) => x.id === id)) bad('That story is already gone', 404, 'not_found'); save((d) => { d.news = d.news.filter((x) => x.id !== id); }); },
    hideNews(id, hidden) { if (typeof hidden !== 'boolean' || !/^[a-z]+-[a-z0-9-]{1,60}$/.test(id)) bad('Unknown story'); save((d) => { d.hiddenNews = d.hiddenNews.filter((x) => x !== id); if (hidden) d.hiddenNews = [...d.hiddenNews, id].slice(-200); }); },
    /** Off, on for everyone, or on for a part of the fans first (`percent`). Which part is worked out on each phone, so nobody is followed. */
    setSection(k, on, percent) {
      if (!Object.hasOwn(SECTIONS, k)) bad('Unknown part of the app', 404, 'not_found'); if (typeof on !== 'boolean') bad('Send on as true or false'); if (percent !== undefined && !(Number.isInteger(percent) && percent >= 1 && percent <= 100)) bad('Choose a share from 1 to 100');
      save((d) => { d.hidden = d.hidden.filter((x) => x !== k); if (!on) d.hidden.push(k); delete d.part[k]; if (on && percent < 100) d.part[k] = percent; });
    },
    /** Fans who see a feature before everyone else. Never sent to browsers. */
    isEarly: (id) => load().testers.includes(id),
    early(id, on) { save((d) => { d.testers = d.testers.filter((x) => x !== id); if (on) d.testers.push(id); }); },
    setRank(key, name, rating) { if (rating !== null && !(Number.isInteger(rating) && rating >= 1 && rating <= 1000)) bad('Points go from 1 to 1000'); save((d) => { const list = (d.ranks[key] ??= {}); if (rating === null) delete list[name]; else list[name] = rating; if (!Object.keys(list).length) delete d.ranks[key]; }); },
    setReport(no, kind, text) { save((d) => { if (text === null) delete d.reports[`${no}:${kind}`]; else d.reports[`${no}:${kind}`] = words(text, 20, 3000, 'The text'); }); },
    /** Fans who may not write in the chat. Never sent to browsers. */
    isMuted: (id) => load().muted.includes(id),
    mute(id, on) { save((d) => { d.muted = d.muted.filter((x) => x !== id); if (on) d.muted.push(id); }); },
    report: (no, kind) => load().reports[`${no}:${kind}`] ?? null,
    /** The series that are on this year or next, for the admin's list. */
    seriesList(now) {
      const y = new Date(now).getUTCFullYear(), { series, off } = load(), mine = new Set(series.map((s) => s.slug)), all = [y - 1, y, y + 1].flatMap((v) => calendar(v, true)).filter((x) => x.end >= now);
      return all.filter((x, i) => all.findIndex((o) => o.slug === x.slug) === i).map((x) => ({ slug: x.slug, name: seriesBySlug(x.slug).name, teams: seriesBySlug(x.slug).teams.length, start: x.start, end: x.end, on: x.start - (x.early ?? 0) <= now, yours: mine.has(x.slug), off: off.includes(x.slug) }));
    },
  };
}
