import { squadOf, registerContent, seriesBySlug, TEST_SERIES, testCalendar, bowlingTeam, calendar, seriesOn, currentSeries, teamNow, registerSeasons, SERIES, seriesOf, buildScorecard, creaseOf, TEAMS, battingTeam, fixtureOf, battingFirst, registerToss, registerBattingFirst, winProbability, winTimeline, keyMoments, wagonShots, pitchMap, projectedScore, partnerships, shortName, shortHow, partnership, overByOver, inningsFacts, playerOfMatch, statsOf, lineup } from '/shared/game.js';
import { createGraphs } from '/graphs.js';
import { REAL, realCard, realState, upTo } from '/real.js';
import { face as portrait, picture } from '/pictures.js';
import { flag } from '/flags.js';

/* The language of the menus and buttons. English is in the code; the others are fetched only when someone picks one. */
const LANG = (() => { try { const l = JSON.parse(localStorage.getItem('kb_prefs') || '{}').lang; return ['hi', 'te', 'ta', 'kn'].includes(l) ? l : 'en'; } catch { return 'en'; } })();
const WORDS = LANG === 'en' ? null : await import('/lang.js').then((m) => m.wordsIn(LANG), () => null); // offline before it was saved: English
const tr = (t) => WORDS?.get(t) ?? t;
document.documentElement.lang = WORDS ? LANG : 'en';
if (WORDS) for (const e of document.querySelectorAll('.tabbar span, .skip, #wGo, #bootSkip')) if (!e.childElementCount) e.textContent = tr(e.textContent);

const MATCH = 'demo';
const TABS = ['overview', 'summary', 'scorecard', 'commentary', 'stats', 'graphs', 'squads', 'table', 'h2h']; // live and finished matches alike; the last is the points table in a league, head to head otherwise
const EVENT_TABS = ['overview', 'squads', 'table', 'h2h', 'tickets'];
const MORE = ['predict', 'leaderboard', 'chat', 'ask']; // opened from the Summary of a live match
const TAB_NAME = { squads: 'Squads', tickets: 'Tickets', overview: 'Overview', summary: 'Summary', stats: 'Statistics', graphs: 'Graphs', table: 'Points table', h2h: 'Head to head', scorecard: 'Scorecard', commentary: 'Commentary', predict: 'Predict', leaderboard: 'Leaderboard', chat: 'Chat', ask: 'Ask' };
const $ = (s) => document.querySelector(s);
/* The browser keeps only what it needs to show who is signed in. Email and phone stay in memory, fetched when the account page opens. */
function slimUser(u) { return u ? { id: u.id, name: u.name, role: u.role, createdAt: u.createdAt } : null; }
{ const old = localStorage.getItem('kb_user'); if (old && old.includes('"email"')) localStorage.setItem('kb_user', JSON.stringify(slimUser(JSON.parse(old)))); }
const S = { m: null, inn: [], lastSeq: 0, token: localStorage.getItem('kb_token'), user: slimUser(JSON.parse(localStorage.getItem('kb_user') || 'null')),
  route: { name: 'home' }, tab: 'summary', nav: 0, filter: 'all', results: null, resErr: false, past: null, acct: null, editing: false,
  chat: [], board: null, preds: [], summary: null, pick: null,
  alerts: localStorage.getItem('kb_alerts') === '1', loading: true, loadErr: null, fresh: 0, conn: 'wait' };
const PREFS = { wk: true, ms: true, start: false, mine: false, pl: true, sound: false, text: 'normal', theme: 'light', lang: 'en' };
S.prefs = { ...PREFS, ...JSON.parse(localStorage.getItem('kb_prefs') || '{}') };
S.follow = JSON.parse(localStorage.getItem('kb_follow') || '[]');
S.followP = JSON.parse(localStorage.getItem('kb_follow_p') || '[]'); S.photo = null;
/* What the admin changed: extra series, player names, and the parts of the app that are off. */
S.hidden = JSON.parse(localStorage.getItem('kb_hidden') || '[]');
const off = (k) => S.hidden.includes(k), PART = { news: 'news', play: 'play', ask: 'ask', tickets: 'tickets', rankings: 'rankings', tests: 'tests', test: 'tests', real: 'real', predict: 'play', leaderboard: 'play', chat: 'chat' }, gone = (name) => !!PART[name] && off(PART[name]);
function paintNav() { document.querySelectorAll('.tabbar a').forEach((a) => { a.parentElement.hidden = gone(a.dataset.nav); }); }
function learn({ content, seasons }) {
  if (content) {
    const key = JSON.stringify(content); S.content = content;
    if (key !== learn.key) {
      const was = TEAMS.map((t) => [...t.players]); learn.key = key; registerContent(content); S.hidden = content.hidden; localStorage.setItem('kb_hidden', JSON.stringify(S.hidden)); paintNav(); S.testsAt = 0; applyLook(content);
      const now = new Map(TEAMS.flatMap((t, i) => t.players.map((n, k) => [was[i][k], n]))), next = [...new Set(S.followP.map((n) => now.get(n) ?? n))]; // following carries over to a player's new name
      if (String(next) !== String(S.followP)) { S.followP = next; localStorage.setItem('kb_follow_p', JSON.stringify(next)); }
    }
  }
  registerSeasons(seasons);
}
/** The admin's colours, notice and welcome words. The colours are a stylesheet from the server: it is asked for again when they change while the app is open. */
function applyLook({ theme, notice, welcome }) {
  const key = JSON.stringify(theme ?? null), link = document.querySelector('#look');
  if (applyLook.key !== undefined && applyLook.key !== key) { const next = link.cloneNode(); next.href = `/look.css?${Date.now()}`; next.onload = () => { link.remove(); document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--m-red').trim() || '#d3122e'; }; link.after(next); }
  applyLook.key = key; S.notice = notice ?? null; localStorage.setItem('kb_words', JSON.stringify(welcome ?? null)); welcomeWords();
}
function welcomeWords() {
  const w = JSON.parse(localStorage.getItem('kb_words') || 'null'), t = document.querySelector('#wTitle'), s = document.querySelector('.w-sub'); if (!t || !s) return; // the welcome screen is gone once it has been left
  welcomeWords.usual ??= [t.textContent, s.textContent]; t.textContent = w?.title ?? welcomeWords.usual[0]; s.textContent = w?.sub ?? welcomeWords.usual[1];
}
function noticeCard() {
  const n = S.notice; if (!n || (n.until && n.until < Date.now()) || localStorage.getItem('kb_notice') === n.id) return null;
  return h('div', { class: `notice ${n.kind}`, role: 'note' }, icon('bell'), h('p', {}, n.text), h('button', { type: 'button', 'aria-label': 'Close this notice', onclick: (e) => { localStorage.setItem('kb_notice', n.id); e.currentTarget.parentElement.remove(); } }, '×'));
}
const night = matchMedia('(prefers-color-scheme:dark)');
function applyPrefs() { const r = document.documentElement; r.dataset.text = S.prefs.text; r.toggleAttribute('data-night', S.prefs.theme === 'dark' || (S.prefs.theme === 'auto' && night.matches)); }
night.addEventListener('change', applyPrefs);
function setPref(k, v) { S.prefs[k] = v; localStorage.setItem('kb_prefs', JSON.stringify(S.prefs)); applyPrefs(); if (['wk', 'start', 'mine'].includes(k)) syncPush(); }
applyPrefs(); paintNav(); welcomeWords();

/* ---------- helpers ---------- */
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('aria-') && typeof v === 'boolean') { el.setAttribute(k, String(v)); continue; } // aria states need the words true and false
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'class') el.className = v; else el.setAttribute(k, v === true ? '' : k === 'aria-label' || k === 'placeholder' ? tr(v) : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(tr(String(k))));
  return el;
}
const icon = (id) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); const u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', `#i-${id}`); s.append(u); return s; };
async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api${path}`, { method, headers: { 'content-type': 'application/json', ...(S.token ? { authorization: `Bearer ${S.token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }).catch(() => { throw new Error('No connection. Check your internet'); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error?.message || `Request failed (${res.status})`), { status: res.status, retry: res.headers.get('retry-after') });
  return data;
}
function toast(msg) { const t = $('#toast'); t.textContent = tr(msg); t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 3500); }
const label = (b) => (b.wicket ? ['W', 'w'] : b.extraType === 'wd' ? ['Wd', 'x'] : b.extraType === 'nb' ? [`Nb${b.runs ? '+' + b.runs : ''}`, 'x'] : b.extraType === 'b' ? [`B${b.extras}`, 'x'] : b.extraType === 'lb' ? [`Lb${b.extras}`, 'x'] : [String(b.runs), b.runs === 6 ? 'b6' : b.runs === 4 ? 'b4' : '']);
const ballEl = (b) => { const [t, c] = label(b); return h('span', { class: `ball ${c}`, 'aria-label': b.wicket ? 'Wicket' : b.extraType ? `Extra ${t}` : `${t} runs` }, t); };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const learnOrder = (no, toss, firstName) => { if (toss) registerToss(no, toss); else if (firstName) registerBattingFirst(no, firstName); };
const sc = () => (S.m ? buildScorecard(S.inn, S.m.innings, creaseOf(S.inn, S.m.innings)) : null);
const matchLabel = (no) => `${fixtureOf(no).competition} · Match ${no}`;
const liveNo = () => Math.ceil((S.m?.innings ?? 1) / 2);
const teamBy = (name) => TEAMS.find((t) => t.name === name);
const plink = (n) => h('a', { class: 'plink', href: `#/player/${encodeURIComponent(n)}` }, n);
const following = (slug) => S.follow.includes(slug);
const followsMatch = (no) => fixtureOf(no).teams.some((t) => following(t.slug));
const favTag = (no) => (followsMatch(no) ? h('span', { class: 'fav-tag' }, '★ My team') : null);
function toggleFollow(t) {
  S.follow = following(t.slug) ? S.follow.filter((x) => x !== t.slug) : [...S.follow, t.slug];
  localStorage.setItem('kb_follow', JSON.stringify(S.follow)); if (S.prefs.mine) syncPush(); toast(following(t.slug) ? `Following ${t.name}` : `Unfollowed ${t.name}`);
}
const followingP = (name) => S.followP.includes(name);
const playersIn = (no) => { const all = fixtureOf(no).teams.flatMap((t) => t.players); return S.followP.filter((n) => all.includes(n)); };
function toggleFollowP(name) {
  S.followP = followingP(name) ? S.followP.filter((x) => x !== name) : [...S.followP, name].slice(-50);
  localStorage.setItem('kb_follow_p', JSON.stringify(S.followP)); if (S.prefs.mine) syncPush(); toast(followingP(name) ? `Following ${name}` : `Unfollowed ${name}`);
}
/** One Follow button for teams and players. In a list (after is set) a followed one is just the star, to leave room for the text. */
function followBtn(name, is, toggle, after) {
  const b = h('button', { class: 'btn follow', type: 'button', 'aria-label': `Follow ${name}`, onclick: () => { toggle(); paint(); after?.(); } });
  const paint = () => { b.setAttribute('aria-pressed', String(is())); b.textContent = is() ? (after ? '★' : `★ ${tr('Following')}`) : tr('Follow'); }; paint(); return b;
}
/* An upcoming match starts when the live one ends, then one match length after each. The schedule is simulated, so this is a close estimate. */
function startsIn(no) {
  const m = S.m; if (!m?.schedule) return null;
  const sch = m.schedule, legal = S.inn.reduce((n, b) => n + (b.legal ? 1 : 0), 0), left = Math.max(0, sch.ballsPerMatch - (m.innings % 2 === 0 ? m.oversLimit * 6 : 0) - legal);
  return (left + (no - liveNo() - 1) * sch.ballsPerMatch) * sch.msPerBall;
}
const etaText = (ms) => (ms == null ? '' : ms < 60000 ? 'Starts in under a minute' : `Starts in about ${Math.round(ms / 60000)} min`);
const etaEl = (no) => h('span', { class: 'eta', 'data-no': no }, etaText(startsIn(no)));
const refreshEta = () => document.querySelectorAll('.eta').forEach((e) => { e.textContent = etaText(startsIn(Number(e.dataset.no))); });
const refreshNow = () => document.querySelectorAll('.who-now').forEach((e) => { const t = nowText(e.dataset.team); e.textContent = t.text; e.classList.toggle('on', t.live); });
/** Is this team playing, about to play, or between series? */
function nowText(slug) {
  if (!S.m) return { text: '', live: false };
  const n = teamNow(slug, liveNo(), Date.now());
  if (n.live) return { live: true, text: `Playing now · ${n.series.name}` };
  if (n.matchNo) return { live: false, text: `${etaText(startsIn(n.matchNo)).replace('Starts', 'Next match')} · ${n.series.name}` };
  return { live: false, text: n.next ? `Not in a series now. Next: ${n.next.name}, from ${dayMonth(n.next.start, true)}` : 'Not in a series now' };
}
const nowEl = (slug) => { const t = nowText(slug); return h('span', { class: `who-now${t.live ? ' on' : ''}`, 'data-team': slug }, t.text); };
/* Series dates are whole days, so they are read in UTC and look the same in every time zone. */
const dayMonth = (ts, year) => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
const yearOf = (ts) => new Date(ts).getUTCFullYear();
const datesOf = (x) => (yearOf(x.start) === yearOf(x.end) ? `${dayMonth(x.start)} – ${dayMonth(x.end)}` : `${dayMonth(x.start, true)} – ${dayMonth(x.end, true)}`);
setInterval(() => { refreshEta(); refreshNow(); }, 15000);
const initial = (s) => (s || '?').trim()[0].toUpperCase();
const since = (ms) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

/* ---------- pieces every page shares ---------- */
const setTitle = (t) => { $('#barTitle').textContent = tr(t); };
const logoImg = (src, size = 34) => h('img', { class: 'li-logo', src, alt: '', width: size, height: size });
const twoLogos = (teams) => h('span', { class: 'li-logos' }, teams.map((t) => logoImg(t.logo, 30)));
const val = (...v) => h('strong', { class: 'val' }, v);
const chev = () => h('span', { class: 'li-go', 'aria-hidden': 'true' }, '›');
const liRow = ({ left, title, sub, right, href, label }, ...more) => h(href ? 'a' : 'div', { class: 'li', href, 'aria-label': label }, left, h('span', { class: 'li-m' }, h('b', {}, title), sub ? h('small', {}, sub) : null), right, more);
const listCard = (...rows) => h('section', { class: 'card' }, rows);
const emptyCard = (...what) => card(null, h('div', { class: 'empty' }, what));
const tilesCard = (list, cols = 3) => h('section', { class: 'card tiles-c', style: `--cols:${cols}` }, list.map(([v, k]) => tile(v, k)));
const pairOf = (label, names, on) => { const btns = names.map((n, k) => h('button', { class: 'inns-b', type: 'button', 'aria-pressed': k === 0, onclick: () => { btns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === k))); on(k); } }, n)); return h('div', { class: 'innsw', role: 'group', 'aria-label': label }, btns); };
const segBar = (label, items) => h('nav', { class: 'segbar', 'aria-label': label }, items.map(([t, href, on]) => h('a', { href, 'aria-current': on ? 'page' : null }, t)));
const footNote = (t) => h('p', { class: 'foot-note' }, t);
/** One score card for every match in the app: both teams, the state between them, and one line underneath. */
function matchCard({ id, href, label, sub, fav, sides, kind, line, small = true }) {
  return h('a', { id, class: `score-card mlink${small ? ' sm' : ''}`, href, 'aria-label': label },
    sub ? h('div', { class: 'sc-sub' }, h('span', {}, sub), fav) : null,
    h('div', { class: 'sc-row' }, teamBox(...sides[0]), teamBox(...sides[1]), badgeEl(kind)),
    h('div', { class: 'sc-line' }, line));
}
const placeOf = (no) => { const f = fixtureOf(no); return `${f.competition} · ${f.venue.name}, ${f.venue.city}`; };
function liveSides(m, card) {
  const bat = battingTeam(m.innings), t = card.total, no = Math.ceil(m.innings / 2), first = battingFirst(no), other = fixtureOf(no).teams.find((x) => x !== first);
  return [first, other].map((team) => (team.name === bat.name ? [team, `${t.runs}/${t.wickets}`, `${t.overs} ov`] : [team, m.target != null ? String(m.target - 1) : null, m.target != null ? '1st inns' : 'Yet to bat', 'off']));
}
const resultSides = (r) => r.teams.map((t, i) => [teamBy(t.name) ?? unknownTeam(t.name), `${t.runs}/${t.wickets}`, `${t.overs} ov`, t.runs < r.teams[1 - i].runs ? 'off' : '']);
/** Two results side by side as one bar: first side navy, second red, ties grey. */
function splitBar(label, a, b, ties, la, lb) {
  return h('div', { class: 'split-b' }, h('div', { class: 'split', role: 'img', 'aria-label': label }, a ? h('i', { class: 'a', style: `flex:${a}` }) : null, ties ? h('i', { class: 'c', style: `flex:${ties}` }) : null, b ? h('i', { class: 'b', style: `flex:${b}` }) : null),
    h('div', { class: 'split-l' }, h('span', {}, la), ties ? h('span', { class: 'mid' }, `Tied ${ties}`) : null, h('span', {}, lb)));
}
const squadList = (list) => listCard(list.map((x) => liRow({ left: avatar(x.name, 1), title: x.name, sub: rolePill(x), right: chev(), href: `#/player/${encodeURIComponent(x.name)}` })));
const kvRows = (list) => h('dl', { class: 'card rows' }, list.map(([k, v]) => h('div', { class: 'row' }, h('dt', {}, k), h('dd', {}, v))));
/* Ask, Chat, Squads and Overview do not change with each ball. Rebuilding them would wipe what a fan is typing or reading. Squads and Overview follow the match. */
const STILL = { ask: false, chat: false, squads: true, overview: true, table: true, h2h: true };
function panelKey() {
  return STILL[S.tab] ? `${S.tab}${liveNo()}` : S.tab;
}
const ordinal = (n) => `${n}${(n % 100 > 10 && n % 100 < 14 ? '' : ['', 'st', 'nd', 'rd'][n % 10]) || 'th'}`;
const clock = (ts) => (ts ? new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '');
const statFace = (d, c, x) => { const logo = d.teams.find((t) => t.name === (c.group === 'Team' ? x?.name : x?.team))?.logo; return c.group === 'Team' && logo ? logoImg(logo) : x ? avatar(x.name, c.group === 'Bowling' ? 0 : 1) : h('span', { class: 'pav none', 'aria-hidden': 'true' }, '–'); };
const leaderRow = (d, c) => { const x = c.rows[0]; return liRow({ left: statFace(d, c, x), title: x ? x.name : 'No one yet', sub: c.title, right: val(x ? x.value : '–'), href: `#/series/${d.slug}/stats/${c.key}` }); };
const crestLi = (name) => { const t = teamBy(name); return t ? logoImg(t.logo) : avatar(name, 0); };
const ticketStub = (t) => h('article', { class: 'card stub' }, h('div', { class: 'stub-m' }, h('b', {}, t.teams.join(' v ')), h('span', {}, `${t.venue.name}, ${t.venue.city}`), h('span', {}, `${plural(t.qty, 'seat')}, ${t.standName}`)), h('div', { class: 'stub-r' }, h('b', {}, money(t.total)), h('span', { class: 'stub-ref' }, t.ref)));

/* ---------- shared match-card pieces ---------- */
/* match page: both sides of the score card; the badge sits between them */
const teamBox = (team, score, sub, cls = '') => h('div', { class: `tbox ${cls}`.trim() }, h('div', { class: 'tbox-top' }, team.logo ? h('img', { src: team.logo, alt: '', width: '52', height: '52' }) : h('span', { class: 'crest txt', 'aria-hidden': 'true' }, team.short), score || sub ? h('div', { class: 'tbox-score' }, score ? h('b', {}, score) : null, h('span', {}, sub)) : null), h('span', { class: 'tbox-name' }, team.name));
const setTeams = (a, b) => $('#teams').replaceChildren(teamBox(...a), teamBox(...b));
const setBar = (a, b) => { $('#barTitle').textContent = `${a.short} v ${b.short}`; };
const unknownTeam = (name) => ({ short: name.slice(0, 2).toUpperCase(), name });
function matchTeams(m, card) {
  const sides = liveSides(m, card); setBar(sides[0][0], sides[1][0]); setTeams(...sides);
}
function liveStatus(m, card) { if (S.content?.paused) return 'Play is paused';
  const bat = battingTeam(m.innings), t = card.total, left = Math.max(0, m.oversLimit * 6 - t.legalBalls);
  return m.target != null ? `${bat.name} need ${Math.max(0, m.target - t.runs)} runs from ${plural(left, 'ball')}` : `${bat.name} are batting · Run rate ${Number(t.runRate).toFixed(2)}`;
}
const badgeEl = (kind) => h('span', { class: `badge ${kind === 'live' ? (S.conn === 'live' ? 'live' : 'wait') : kind}` }, h('i', { 'aria-hidden': 'true' }), h('span', {}, kind === 'live' ? (S.conn === 'live' ? 'LIVE' : S.conn === 'wait' ? 'Connecting' : 'Offline') : kind === 'done' ? 'RESULT' : kind === 'real' ? 'REAL' : 'UPCOMING'));

/* ---------- home ---------- */

function liveCard({ id, small = false, sub = true } = {}) {
  const m = S.m, no = liveNo();
  return matchCard({ id, small, href: '#/match/summary', label: `${matchLabel(no)}, live. ${liveStatus(m, sc())}. Open match`, sub: sub ? placeOf(no) : null, fav: favTag(no), sides: liveSides(m, sc()), kind: 'live', line: liveStatus(m, sc()) });
}
function resultCard(r, { sub = true } = {}) {
  return h('div', { class: 'score-wrap' }, matchCard({ href: `#/result/${r.matchNo}/summary`, label: `${matchLabel(r.matchNo)}, ${r.result}. Open match`, sub: sub ? placeOf(r.matchNo) : null, fav: favTag(r.matchNo), sides: resultSides(r), kind: 'done', line: r.result }), off('voice') ? null : recapRow(r));
}
const realSides = (scores) => REAL.teams.map((t, i) => [teamBy(t.name), ...scores(t, i)]);
const realHome = () => (off('real') ? [] : [subHead('Real match'), matchCard({ href: '#/real', label: `${REAL.title}. ${REAL.result}. Play it back ball by ball`, sub: `${REAL.title} · ${REAL.date}`, sides: realSides((t, i) => [t.score, t.overs, i ? 'off' : '']), kind: 'real', line: 'Play it back ball by ball' })]);

/* ---------- AI match summary ---------- */
const RECAP_LANGS = [['en', 'English', 'en-IN'], ['hi', 'हिन्दी', 'hi-IN'], ['te', 'తెలుగు', 'te-IN'], ['ta', 'தமிழ்', 'ta-IN'], ['kn', 'ಕನ್ನಡ', 'kn-IN']];
const recaps = new Map(); // one player per match, so a refresh of the list does not cut off what is playing
let stopRecap = () => {};
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** Under a finished match in a list: one line that opens the player. */
function recapRow(r) {
  const key = `row${r.matchNo}`;
  if (recaps.has(key)) return recaps.get(key);
  const slot = h('div', { id: `recap-${r.matchNo}`, hidden: true });
  const btn = h('button', { type: 'button', class: 'recap-open', 'aria-expanded': false, 'aria-controls': slot.id, 'aria-label': `AI match summary, ${r.teams.map((t) => t.name).join(' v ')}`, onclick: () => {
    const open = slot.hidden; slot.hidden = !open; btn.setAttribute('aria-expanded', String(open));
    if (open && !slot.firstChild) slot.append(recapPlayer(r)); else if (!open) stopRecap();
  } }, icon('ai'), h('span', {}, 'AI match summary'), h('i', { class: 'recap-go', 'aria-hidden': 'true' }));
  const el = h('div', { class: 'recap-row' }, btn, slot); recaps.set(key, el); return el;
}
/* ---------- written match recap ---------- */
const drawn = (cls, svg) => { const d = h('span', { class: cls }); d.innerHTML = svg; return d; };
const storyPics = (s) => h('div', { class: 'st-pics', role: 'group', 'aria-label': 'Drawings of the match' }, s.pictures.map((x) => h('figure', {}, drawn('st-pic', picture(x)), h('figcaption', {}, x.caption))));
function momentCard(c) {
  if (c.type === 'team') return h('div', { class: 'mo-card team' }, h('img', { src: c.logo, alt: '', width: 34, height: 34 }), h('div', { class: 'mo-m' }, h('b', {}, c.text), c.sub ? h('small', {}, c.sub) : null), c.ts || c.tag ? h('div', { class: 'mo-tag' }, c.label ? h('small', {}, c.label) : null, h('b', {}, c.ts ? new Date(c.ts).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : c.tag)) : null);
  return h('div', { class: `mo-card ${c.type}` }, h('div', { class: 'mo-face' }, drawn('', portrait(c.name, c.colors, c.women)), h('span', {}, c.type === 'out' ? 'Out' : 'Not out')),
    h('div', { class: 'mo-m' }, h('div', { class: 'mo-n' }, h('b', {}, shortName(c.name)), h('b', { class: 'mo-r' }, `${c.runs} (${c.balls})`), c.wicket ? h('span', { class: 'mo-w' }, `Wkt ${c.wicket}`) : null), c.how ? h('small', {}, shortHow(c.how)) : null),
    h('dl', { class: 'mo-s' }, h('div', {}, h('dt', {}, '4s/6s'), h('dd', {}, `${c.fours}/${c.sixes}`)), h('div', {}, h('dt', {}, 'SR'), h('dd', {}, Number(c.strikeRate).toFixed(1)))));
}
/** The start of the recap on the page; the rest opens over it. */
function reportCard(r) {
  const box = h('div', { class: 'st' }), el = card('AI match recap', box);
  const load = async () => {
    box.replaceChildren(skel()); let s; try { s = await api(`/matches/${MATCH}/events/${r.matchNo}/recap`); } catch (e) { box.replaceChildren(errBox(`Couldn't load the recap: ${e.message}`, load)); return; }
    box.replaceChildren(h('h2', { class: 'st-head' }, s.headline), storyPics(s), h('p', { class: 'st-text clip' }, s.text), h('button', { type: 'button', class: 'btn primary st-open', 'aria-haspopup': 'dialog', onclick: () => openStory(r, s) }, 'Read the full recap'));
  };
  load(); return el;
}
function openStory(r, s) {
  let show = 0; const list = h('div', { class: 'st-list' }), body = h('div', { class: 'st-body' }), text = h('p', { class: 'st-text clip' }, s.text), dlg = h('dialog', { class: 'st-dlg', 'aria-label': 'AI match recap' }), off = () => dlg.close();
  const more = h('button', { type: 'button', class: 'st-more', 'aria-expanded': false, onclick: () => { const open = !text.classList.toggle('clip'); more.setAttribute('aria-expanded', open); more.textContent = open ? 'Read less' : 'Read more'; } }, 'Read more');
  const draw = () => list.replaceChildren(...s.innings.filter((i) => !show || i.no === show).map((i) => h('section', { class: 'st-inn' }, h('h3', {}, h('img', { src: i.team.logo, alt: '', width: 28, height: 28 }), `${i.team.short} ${i.runs}/${i.wickets}, ${i.no === 1 ? '1st' : '2nd'} innings`, i.won ? h('span', { class: 'st-won', role: 'img', 'aria-label': 'Winners' }, icon('trophy')) : null),
    i.moments.map((m) => h('article', { class: 'mo' }, h('h4', {}, m.title), m.text ? h('p', {}, m.text) : null, m.card ? momentCard(m.card) : null)))));
  const chips = h('div', { class: 'st-chips', role: 'group', 'aria-label': 'Innings' }, ['All', '1st innings', '2nd innings'].map((t, k) => h('button', { type: 'button', 'aria-pressed': k === 0, onclick: () => { show = k; [...chips.children].forEach((x, i) => x.setAttribute('aria-pressed', i === k)); draw(); if (body.scrollTop > chips.offsetTop) body.scrollTop = chips.offsetTop; } }, t)));
  const thumbs = [true, false].map((up) => h('button', { type: 'button', class: 'recap-vote', 'aria-pressed': false, 'aria-label': up ? 'Good recap' : 'Bad recap', onclick: async (e) => {
    if (thumbs.some((b) => b.getAttribute('aria-pressed') === 'true')) return; const b = e.currentTarget; b.setAttribute('aria-pressed', 'true');
    try { await api(`/matches/${MATCH}/events/${r.matchNo}/summary/vote`, { method: 'POST', body: { lang: 'en', up } }); } catch (x) { b.setAttribute('aria-pressed', 'false'); toast(x.message); }
  } }, icon(up ? 'up' : 'down')));
  body.append(h('h2', { class: 'st-head' }, s.headline), storyPics(s), text, more, chips, list, h('div', { class: 'st-foot' }, h('p', {}, s.source === 'admin' ? 'Written by the Krikbuzz team.' : s.source === 'ai' ? 'Worded by AI from the scorecard, so it can be wrong. The pictures are drawings.' : 'Written automatically from the scorecard. The pictures are drawings.'), h('span', { class: 'recap-votes' }, thumbs)));
  dlg.append(h('header', { class: 'st-bar' }, h('strong', {}, 'AI match recap'), h('button', { type: 'button', class: 'st-x', 'aria-label': 'Close recap', onclick: off }, '×')), body);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) off(); }); addEventListener('hashchange', off, { once: true });
  dlg.addEventListener('close', () => { removeEventListener('hashchange', off); dlg.remove(); document.documentElement.classList.remove('st-lock'); });
  draw(); document.body.append(dlg); document.documentElement.classList.add('st-lock'); dlg.showModal(); body.scrollTop = 0;
}
function recapPlayer(r) {
  if (recaps.has(r.matchNo)) return recaps.get(r.matchNo);
  const path = `/matches/${MATCH}/events/${r.matchNo}/summary`, audio = new Audio(); audio.preload = 'none';
  let lang = localStorage.getItem('kb_lang'), info = null, loaded = null, speaking = false, turn = 0;
  if (!RECAP_LANGS.some(([k]) => k === lang)) lang = 'en';
  const bar = h('input', { type: 'range', class: 'recap-bar', min: 0, max: 100, step: 0.1, value: 0, disabled: true, 'aria-label': 'Position in the summary', oninput: () => { if (audio.duration) audio.currentTime = (bar.value / 100) * audio.duration; } });
  const at = h('span', {}, '0:00'), len = h('span', {}, ''), play = h('button', { type: 'button', class: 'btn primary recap-play' });
  const face = (mode) => { play.replaceChildren(...(mode === 'wait' ? ['Preparing…'] : mode === 'on' ? [icon('pause'), speaking ? 'Stop' : 'Pause'] : [icon('play'), 'Listen'])); play.setAttribute('aria-busy', String(mode === 'wait')); };
  const paint = () => { const d = audio.duration, p = Number.isFinite(d) && d ? (audio.currentTime / d) * 100 : 0; bar.value = p; bar.style.setProperty('--p', `${p}%`); bar.setAttribute('aria-valuetext', mmss(audio.currentTime)); at.textContent = mmss(audio.currentTime); len.textContent = Number.isFinite(d) ? mmss(d) : ''; bar.disabled = !Number.isFinite(d); };
  const stop = () => { turn++; audio.pause(); if (speaking) { speaking = false; speechSynthesis.cancel(); } face('off'); };
  const load = async () => { if (info?.lang === lang) return info; const want = lang, got = await api(`${path}?lang=${want}`); if (want === lang) info = got; return got; };
  /** No server voice: use the phone or computer's own, if it has one for this language. */
  const device = (got) => {
    const v = 'speechSynthesis' in window ? speechSynthesis.getVoices().find((x) => x.lang.replace('_', '-').startsWith(lang)) : null;
    if (!v) { face('off'); toast('The voice is not available right now. Try again later.'); return; }
    const u = new SpeechSynthesisUtterance(got.text); u.voice = v; u.lang = v.lang; u.onend = u.onerror = () => { if (speaking) { speaking = false; face('off'); } };
    speaking = true; speechSynthesis.cancel(); speechSynthesis.speak(u); face('on');
  };
  play.addEventListener('click', async () => {
    if (play.getAttribute('aria-busy') === 'true') return;
    if (speaking || (loaded && !audio.paused)) return stop();
    stopRecap(); stopRecap = stop; const mine = ++turn; face('wait');
    // Started inside the click itself: phones refuse sound that begins later.
    if (loaded !== lang) { audio.src = `/api${path}/audio?lang=${lang}`; loaded = lang; }
    const sound = audio.play().then(() => true, () => false);
    let got; try { got = await load(); } catch (e) { if (mine === turn) { stop(); loaded = null; toast(e.message); } return; }
    const ok = await sound; if (mine !== turn) return;
    if (ok) face('on'); else { loaded = null; device(got); }
  });
  for (const e of ['timeupdate', 'loadedmetadata', 'durationchange']) audio.addEventListener(e, paint);
  audio.addEventListener('ended', () => { audio.currentTime = 0; stop(); paint(); });
  const pick = h('select', { 'aria-label': 'Summary language', onchange: () => { stop(); lang = pick.value; localStorage.setItem('kb_lang', lang); loaded = null; audio.removeAttribute('src'); audio.load(); paint(); vote(null); } }, RECAP_LANGS.map(([k, n, code]) => h('option', { value: k, lang: code, selected: k === lang }, n)));
  const thumb = (up) => h('button', { type: 'button', class: 'recap-vote', 'aria-pressed': false, 'aria-label': up ? 'Good summary' : 'Bad summary', onclick: async () => {
    if (thumbs.some((b) => b.getAttribute('aria-pressed') === 'true')) return;
    vote(up); try { await api(`${path}/vote`, { method: 'POST', body: { lang, up } }); toast('Thanks for telling us'); } catch (e) { vote(null); toast(e.message); }
  } }, icon(up ? 'up' : 'down'));
  const thumbs = [thumb(true), thumb(false)], vote = (v) => thumbs.forEach((b, i) => b.setAttribute('aria-pressed', String(v === (i === 0))));
  const send = async () => {
    try { const { text } = await load(), url = `${location.origin}/#/result/${r.matchNo}/summary`;
      if (navigator.share) return await navigator.share({ title: 'AI match summary', text, url }); await navigator.clipboard.writeText(`${text} ${url}`); toast('Summary copied'); }
    catch (e) { if (e.name !== 'AbortError') toast('Could not share from here'); }
  };
  face('off'); paint();
  const el = h('div', { class: 'recap' },
    h('div', { class: 'recap-top' }, h('label', { class: 'recap-lang' }, icon('lang'), pick), play),
    bar, h('div', { class: 'recap-time' }, at, len),
    h('div', { class: 'recap-foot' }, h('button', { type: 'button', class: 'btn', onclick: send }, icon('share'), 'Share'), h('span', { class: 'recap-votes' }, thumbs)));
  recaps.set(r.matchNo, el); return el;
}
function upcomingCard(no) {
  const [a, b] = fixtureOf(no).teams; // who bats first is decided by the toss, so it is not shown yet
  return matchCard({ href: `#/event/${no}`, label: `${matchLabel(no)}, ${a.name} v ${b.name}, upcoming. Open overview and tickets`, sub: placeOf(no), fav: favTag(no), sides: [[a], [b]], kind: 'soon', line: etaEl(no) });
}
const skel = () => h('div', { 'aria-busy': 'true', 'aria-label': 'Loading' }, h('div', { class: 'skeleton', style: 'height:160px' }), h('div', { class: 'skeleton', style: 'height:160px' }));
const errBox = (msg, retry) => h('div', { class: 'error', role: 'alert' }, msg, ' ', h('button', { class: 'btn', style: 'margin-left:8px', onclick: retry }, 'Try again'));

const upcomingNos = () => { const nos = [1, 2, 3, 4, 5, 6].map((k) => liveNo() + k), fav = nos.filter(followsMatch); return [...fav, ...nos.filter((n) => !followsMatch(n))].slice(0, Math.max(3, fav.length)); };
function homeView() {
  const v = $('#view'), f = S.filter;
  const chips = h('div', { class: 'segbar', role: 'group', 'aria-label': 'Filter matches' }, [['all', 'All'], ['live', 'Live'], ['results', 'Results'], ['upcoming', 'Upcoming']].map(([k, t]) =>
    h('button', { type: 'button', 'data-f': k, 'aria-pressed': f === k, onclick: () => { S.filter = k; homeView(); $(`.segbar [data-f=${k}]`)?.focus({ preventScroll: true }); } }, t)));
  v.replaceChildren(h('div', { class: 'home' }, h('h1', { class: 'sr-only' }, 'Matches'), chips, h('div', { id: 'homeBody' }), h('p', { class: 'sim-note' }, 'Matches here are simulated for this demo, not real fixtures. The one real match is marked.')));
  renderHomeBody();
}
/** A placeholder while the match loads, or what went wrong and another try. */
const waiting = (what = 'the match') => (S.loadErr && !S.m ? errBox(`Couldn't load ${what}: ${S.loadErr}`, load) : skel());
function renderHomeLive() { const s = $('#liveSlot'); if (s) s.replaceChildren(S.m ? liveCard({ small: true }) : waiting('the live match')); }
function renderHomeBody() {
  const body = $('#homeBody'); if (!body) return;
  const f = S.filter, parts = [noticeCard()];
  if (f === 'all') parts.push(subHead('Series', h('a', { class: 'link', href: '#/series' }, 'See all')), h('div', { class: 'series-row' }, currentSeries(Date.now(), S.m ? seriesOf(liveNo()).slug : null).map((x) => h('a', { class: 'series-chip', href: `#/series/${x.slug}` }, x.on ? null : h('small', {}, `From ${dayMonth(x.start)}`), x.name)), testsOn(Date.now()).map((x) => h('a', { class: 'series-chip', href: `#/tests/${x.slug}/${x.year}` }, x.name))));
  if (f === 'all' || f === 'live') parts.push(subHead('Live'), h('div', { id: 'liveSlot' }));
  if (f === 'live') parts.push(footNote('One T20 is live at a time. The next one starts soon after it ends.'));
  loadTests(); if (f === 'all' || f === 'live') parts.push(...homeTests(f));
  if (f === 'all' || f === 'results') {
    const all = S.results ?? [], list = f === 'all' ? all.slice(0, 5) : all.slice(0, 20);
    parts.push(subHead('Results', all.length ? `${all.length} played` : null),
      S.resErr && !S.results?.length ? errBox('Couldn’t load results.', fetchResults) : S.results === null ? skel()
      : list.length ? list.map((r) => resultCard(r)) : emptyCard('No finished matches yet. The first result appears when the live match ends.'),
      f === 'results' ? homeTests(f) : null, realHome(),
      f === 'all' && all.length > 5 ? h('button', { class: 'btn more', type: 'button', onclick: () => { S.filter = 'results'; homeView(); scrollTo(0, 0); } }, `See all ${all.length} results`) : null);
  }
  if (f === 'all' || f === 'upcoming') parts.push(subHead('Upcoming'), S.m ? upcomingNos().map(upcomingCard) : waiting('the next matches'), f === 'upcoming' ? homeTests(f) : null);
  body.replaceChildren(...parts.flat(2).filter(Boolean));
  renderHomeLive();
}
async function fetchResults() {
  try { const r = await api(`/matches/${MATCH}/results`); learn(r); S.results = r.results; S.results.forEach((r) => learnOrder(r.matchNo, r.toss, r.teams[0].name)); S.resErr = false; } catch { S.resErr = true; if (!S.results) S.results = []; }
  renderHomeBody();
}

/* ---------- match view (live) ---------- */
function mountMatch(tab) {
  $('#view').replaceChildren(document.querySelector('#matchTpl').content.cloneNode(true));
  renderTabs(tabList()); setBadge(); renderMatch(); selectTab(tab, { push: false });
}
function renderTabs(list) {
  const box = $('#tabs'); box.replaceChildren(...list.map((t) => h('button', { role: 'tab', id: `t-${t}`, 'aria-controls': 'panel', 'aria-selected': 'false', tabindex: '-1', 'data-tab': t, onclick: () => go(t) }, TAB_NAME[t])));
  box.onkeydown = (e) => {
    const i = list.indexOf(MORE.includes(S.tab) ? 'summary' : S.tab); let n = null;
    if (e.key === 'ArrowRight') n = (i + 1) % list.length; else if (e.key === 'ArrowLeft') n = (i + list.length - 1) % list.length; else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = list.length - 1;
    if (n != null) { e.preventDefault(); selectTab(list[n], { focus: true }); }
  };
}
function renderMatch() {
  renderHomeLive(); paintMini();
  const m = S.m; if (!$('#teams') || S.route.name !== 'match' || !m) return;
  const card = sc(), bat = battingTeam(m.innings), t = card.total; fitTabs();
  $('#matchTitle').textContent = `${matchLabel(liveNo())} · ${m.innings % 2 ? '1st' : '2nd'} innings`;
  matchTeams(m, card); $('#status').textContent = liveStatus(m, card); $('#toss').textContent = m.toss?.text ?? '';
  $('#srLive').textContent = `${bat.name} ${t.runs} for ${t.wickets}, ${t.overs} overs`;
}
/** Says so when the score on screen is not live, and how old it is. */
function paintOffline() {
  const el = $('#offline'); if (S.conn === 'live') S.lost = 0; else if (S.conn === 'bad') S.lost ||= Date.now();
  const off = navigator.onLine === false || (S.lost > 0 && Date.now() - S.lost > 5000), text = off ? `Reconnecting.${S.m && S.at ? ` Showing the score from ${sameDay(S.at) ? '' : `${dayMonth(S.at)}, `}${new Date(S.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : ''}` : '';
  if (el.textContent !== text) el.textContent = text; el.hidden = !off;
}
const sameDay = (t) => new Date(t).toDateString() === new Date().toDateString();
function setBadge() {
  paintOffline();
  const b = $('#liveBadge'); if (b && S.route.name === 'match') { b.className = `badge ${S.conn === 'live' ? 'live' : 'wait'}`; b.lastElementChild.textContent = S.conn === 'live' ? 'LIVE' : S.conn === 'wait' ? 'Connecting' : 'Offline'; }
  renderHomeLive(); paintMini();
}

/* ---------- upcoming match page, overview, tickets ---------- */
function mountEvent(no) {
  $('#view').replaceChildren(document.querySelector('#matchTpl').content.cloneNode(true));
  const [a, b] = fixtureOf(no).teams, badge = $('#liveBadge'); badge.className = 'badge soon'; badge.lastElementChild.textContent = 'UPCOMING';
  $('#matchTitle').textContent = matchLabel(no); setBar(a, b); setTeams([a], [b]); $('#status').replaceChildren(etaEl(no));
  renderTabs(tabList()); selectTab(S.route.tab, { push: false });
}
const money = (n) => `$${n.toLocaleString('en-US')}`;
const num = (n) => n.toLocaleString('en-US');
const crest = (name, size = 24) => { const t = teamBy(name); return t ? h('img', { src: t.logo, alt: '', width: size, height: size }) : null; };
function venueCard(ev, vr) {
  const v = ev.venue;
  return [h('section', { class: 'card venue-card' }, h('img', { class: 'venue-img', src: '/stadium.svg', alt: '' }), h('div', { class: 'venue-body' },
    h('h2', { class: 'venue-name' }, v.name), h('p', { class: 'venue-place' }, icon('pin'), `${v.city}, ${v.country}`))),
    tilesCard([[num(v.capacity), 'Capacity'], [String(vr.matches), 'Matches here'], [String(vr.records.averageFirstInnings), 'Average score']])];
}
function recordsCard(vr) {
  const r = vr.records, line = (x) => `${x.team} v ${x.against}, ${x.season}`, tot = (x) => val(`${x.runs}/${x.wickets}`);
  return [subHead('Ground records'), listCard(
    liRow({ title: 'Highest total', sub: line(r.highestTotal), right: tot(r.highestTotal) }), liRow({ title: 'Lowest total', sub: line(r.lowestTotal), right: tot(r.lowestTotal) }),
    liRow({ title: 'Highest chase', sub: `${r.highestChase.team} chased ${r.highestChase.target - 1}, ${r.highestChase.season}`, right: tot(r.highestChase) }), liRow({ title: 'Lowest chase', sub: `${r.lowestChase.team} chased ${r.lowestChase.target - 1}, ${r.lowestChase.season}`, right: tot(r.lowestChase) }),
    liRow({ title: 'Lowest total defended', sub: `${r.lowestDefended.team} won by ${plural(r.lowestDefended.margin, 'run')}, ${r.lowestDefended.season}`, right: tot(r.lowestDefended) }))];
}
function splitCard(vr) {
  return [subHead('Batting first or chasing', plural(vr.matches, 'match').replace('matchs', 'matches')), card(null, splitBar(`Batting first won ${vr.batFirstWins}, chasing won ${vr.chaseWins}, tied ${vr.ties}`, vr.batFirstWins, vr.chaseWins, vr.ties, `Batting first won ${vr.batFirstWins}`, `Chasing won ${vr.chaseWins}`))];
}
function performersCard(vr) {
  const body = h('div'), person = (x, side, sub, right) => liRow({ left: avatar(x.name, side), title: plink(x.name), sub, right });
  const draw = (i) => { const t = vr.performers[i];
    body.replaceChildren(listCard(t.batters.length ? t.batters.map((b) => person(b, 1, `Best ${b.best}, strike rate ${b.strikeRate.toFixed(1)}, ${plural(b.innings, 'inning')}`, val(plural(b.runs, 'run')))) : h('div', { class: 'empty' }, `${t.team} have not batted here yet.`)),
      listCard(t.bowlers.length ? t.bowlers.map((b) => person(b, 0, `Economy ${b.economy.toFixed(2)}, ${b.runs} runs, ${plural(b.innings, 'inning')}`, val(plural(b.wickets, 'wicket')))) : h('div', { class: 'empty' }, `${t.team} have not bowled here yet.`))); };
  draw(0); return [subHead('Best at this ground'), pairOf('Team', vr.performers.map((t) => t.team), draw), body];
}
function historyCard(vr) {
  return [subHead('Previous matches here'), h('section', { class: 'card hist' }, vr.recent.map((m) => h('div', { class: 'hist-r' },
    ...m.teams.map((t) => h('div', { class: 'hist-s' }, h('span', {}, crest(t.name, 24), t.name), h('span', {}, `${t.runs}/${t.wickets}`))),
    h('div', { class: 'hist-t' }, h('span', { class: 'hist-w' }, m.result), h('span', {}, `${m.season}`))))), footNote('Simulated history: every ground, team and player in this demo is fictional.')];
}
function squadsPanel(p, no) {
  const teams = fixtureOf(no).teams, body = h('div');
  const draw = (i) => { const t = teams[i]; body.replaceChildren(subHead('Playing XI', h('a', { class: 'link', href: `#/team/${t.slug}` }, 'Team page')), squadList(lineup(t))); };
  draw(0); p.append(pairOf('Team', teams.map((t) => t.name), draw), body);
}
function h2hCard(vr) {
  const h2 = vr.headToHead, [x, y] = h2.wins;
  return [subHead('Head to head', `Last ${h2.played}, simulated`), h('section', { class: 'card' }, splitBar(`${x.name} won ${x.n}, ${y.name} won ${y.n}, tied ${h2.ties}`, x.n, y.n, h2.ties, `${x.name} ${x.n}`, `${y.name} ${y.n}`),
    h2.last.map((m) => h('div', { class: 'line-r' }, h('span', {}, m.result), h('small', {}, `${m.season}`))))];
}
async function overviewPanel(p, no) {
  const tok = S.nav, tab = S.tab, still = () => tok === S.nav && S.tab === tab && $('#panel') === p;
  p.append(skel());
  let ev, vr; try { [ev, vr] = await Promise.all([api(`/matches/${MATCH}/events/${no}`), api(`/matches/${MATCH}/events/${no}/venue`)]); } catch (e) { if (still()) p.replaceChildren(errBox(`Couldn't load the overview: ${e.message}`, () => { p.replaceChildren(); overviewPanel(p, no); })); return; }
  if (!still()) return;
  const state = { completed: 'Finished', live: 'Live now', upcoming: 'Upcoming' }[ev.status], ser = seriesOf(ev.matchNo);
  p.replaceChildren(...venueCard(ev, vr),
    kvRows([['Pitch', ev.venue.pitch], ['Toss', ev.toss ? ev.toss.text : 'At the start'], ['Format', `${vr.overs} overs a side`], ['Series', h('a', { class: 'link', href: `#/series/${ser.slug}` }, ser.name)], ['Match', `Match ${ev.matchNo}`], ['Status', state]]),
    ...(S.route.name === 'event' && ev.status === 'upcoming' && !off('tickets') ? [h('button', { class: 'btn primary block', type: 'button', onclick: () => go('tickets') }, 'Book tickets')] : []),
    ...recordsCard(vr), ...splitCard(vr), ...(ser.hasTable ? h2hCard(vr) : []), ...performersCard(vr), ...historyCard(vr));
}
async function ticketsPanel(p, no) {
  const tok = S.nav, tab = S.tab, still = () => tok === S.nav && S.tab === tab && $('#panel') === p;
  p.append(skel());
  let ev; try { ev = await api(`/matches/${MATCH}/events/${no}`); } catch (e) { if (still()) p.replaceChildren(errBox(`Couldn't load tickets: ${e.message}`, () => { p.replaceChildren(); ticketsPanel(p, no); })); return; }
  if (!still()) return;
  p.replaceChildren(ev.status === 'completed' ? card('Tickets', h('div', { class: 'empty' }, 'Booking is closed because this match has finished.')) : ticketCard(ev, p, no));
}
function ticketCard(ev, p, no) {
  let stand = ev.stands.find((s) => s.available > 0)?.id, qty = 2; const msg = h('p', { class: 'msg-line', role: 'status' }), total = h('span', { class: 'tk-total' });
  const cur = () => ev.stands.find((s) => s.id === stand), upd = () => { total.textContent = cur() ? money(cur().price * qty) : '—'; };
  const qtyEl = h('output', { class: 'qty', 'aria-live': 'polite' }, String(qty));
  const step = (d) => { qty = Math.min(6, Math.max(1, qty + d)); qtyEl.textContent = String(qty); upd(); };
  const opts = ev.stands.map((s) => { const full = s.available < 1; return h('button', { type: 'button', role: 'radio', class: 'opt', 'aria-checked': String(s.id === stand), disabled: full, 'data-stand': s.id, onclick: () => { stand = s.id; opts.forEach((o) => o.setAttribute('aria-checked', String(o.dataset.stand === stand))); upd(); } },
    h('span', {}, h('b', {}, s.name), h('small', {}, full ? 'Sold out' : `${s.available.toLocaleString('en-US')} seats left`)), h('b', {}, money(s.price))); });
  const book = h('button', { class: 'btn primary block', type: 'button', onclick: async () => {
    if (!S.user) return openAuth();
    if (!cur()) return; book.disabled = true; msg.textContent = '';
    try { const { ticket } = await api(`/matches/${MATCH}/events/${no}/tickets`, { method: 'POST', body: { stand, qty } }); S.tickets = null; ticketDone(p, ticket); }
    catch (e) { msg.textContent = e.message; book.disabled = false; if (/seats/i.test(e.message)) ticketsPanel(p, no); }
  } }, S.user ? 'Book tickets' : 'Sign in to book');
  upd();
  return h('div', {}, subHead('Pick a stand'), h('section', { class: 'card opts-c', role: 'radiogroup', 'aria-label': 'Stand' }, opts),
    h('section', { class: 'card' }, h('div', { class: 'tk-row' }, h('span', {}, 'Seats'), h('div', { class: 'stepper' }, h('button', { type: 'button', class: 'btn', 'aria-label': 'One seat fewer', onclick: () => step(-1) }, '−'), qtyEl, h('button', { type: 'button', class: 'btn', 'aria-label': 'One more seat', onclick: () => step(1) }, '+'))),
      h('div', { class: 'tk-row' }, h('span', {}, 'Total'), total)), book, msg, footNote('This is a demo booking. No payment is taken and you get a reference.'));
}
function ticketDone(p, t) {
  p.replaceChildren(card(null, h('div', { class: 'card-b tk-done' }, h('h2', {}, 'You are booked'), h('div', { class: 'tk-ref' }, t.ref), h('p', { class: 'p-lead' }, `${t.qty} × ${t.standName} · ${money(t.total)}`),
    h('p', {}, h('b', {}, t.teams.join(' v ')), h('br'), `${t.venue.name}, ${t.venue.city}`), h('p', { class: 'p-lead' }, 'Demo booking: no payment was taken and the ticket is not valid at a real ground.'),
    h('div', { class: 'acc-actions', style: 'padding:0' }, h('a', { class: 'btn primary', href: '#/tickets' }, 'See my tickets'), h('a', { class: 'btn', href: '#/' }, 'Back to matches')))));
}

/* ---------- past match view ---------- */
async function mountResult(no, tab) {
  const tok = S.nav; S.past = null;
  $('#view').replaceChildren(document.querySelector('#matchTpl').content.cloneNode(true));
  const badge = $('#liveBadge'); badge.className = 'badge done'; badge.lastElementChild.textContent = 'RESULT';
  $('#matchTitle').textContent = matchLabel(no); renderTabs(tabList()); selectTab(tab, { push: false });
  if (!S.results || S.resErr) await fetchResults();
  if (tok !== S.nav) return;
  $('#matchTitle').textContent = matchLabel(no); fitTabs();
  const r = S.results?.find((x) => x.matchNo === no);
  if (!S.results || (S.resErr && !S.results.length)) { S.results = null; $('#matchTitle').textContent = `Match ${no}`; $('#teams').replaceChildren(); $('#status').textContent = ''; $('#panel').replaceChildren(errBox('Couldn’t load this match.', () => mountResult(no, S.tab))); return; }
  if (!r) { $('#teams').replaceChildren(); $('#status').textContent = ''; $('#panel').replaceChildren(h('div', { class: 'card' }, h('div', { class: 'empty' }, 'This match is no longer available. ', h('a', { href: '#/', class: 'link' }, 'Back to matches')))); return; }
  const sides = resultSides(r);
  setBar(sides[0][0], sides[1][0]); setTeams(...sides); $('#status').textContent = r.result; $('#status').classList.add('result'); $('#toss').textContent = r.toss?.text ?? '';
  try {
    const { balls } = await api(`/matches/${MATCH}/balls?match=${no}`);
    if (tok !== S.nav) return;
    const inns = [no * 2 - 1, no * 2].map((i) => balls.filter((b) => b.innings === i));
    S.past = { no, r, balls: inns, cards: inns.map((b, i) => buildScorecard(b, no * 2 - 1 + i, creaseOf(b, no * 2 - 1 + i))), sel: 0 };
  } catch (e) { if (tok === S.nav) { $('#panel').replaceChildren(errBox(`Couldn't load this match: ${e.message}`, () => mountResult(no, S.tab))); } return; }
  renderPanel();
}
function inningsSwitch(p) {
  const { r, sel } = S.past;
  p.append(h('div', { class: 'innsw', role: 'group', 'aria-label': 'Innings' }, r.teams.map((t, i) => h('button', { class: 'inns-b', type: 'button', 'aria-pressed': sel === i, onclick: () => { S.past.sel = i; renderPanel(); } }, t.name))));
}

/* ---------- data flow (live match) ---------- */
/** Live balls come over the socket, which the service worker never sees, so its copy is brought up to date here. */
function keepOffline() {
  if (!S.m || !('caches' in window)) return;
  const m = { ...S.m, inningsStartSeq: S.inn[0]?.seq ?? S.m.inningsStartSeq, lastSeq: S.lastSeq, savedAt: S.at }, now = `/api/matches/${MATCH}/balls?since=${m.inningsStartSeq - 1}`, before = prevUrl(m.inningsStartSeq), prev = S.prevInn?.key === m.innings ? S.prevInn.balls : null, key = `${m.innings}|${!!prev}`, put = (c, url, body) => c.put(url, new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } }));
  caches.open('kb-data-v2').then(async (c) => {
    await Promise.all([put(c, `/api/matches/${MATCH}`, m), put(c, now, { balls: S.inn, lastSeq: S.lastSeq })]);
    if (keepOffline.key === key) return; keepOffline.key = key; if (prev) await put(c, before, { balls: prev, lastSeq: S.lastSeq });
    for (const r of await c.keys()) { const u = new URL(r.url), at = u.pathname + u.search; if (u.pathname.endsWith('/balls') && at !== now && !(prev && at === before)) await c.delete(r); } // older innings are not kept for ever
  }).catch(() => {});
}
const prevUrl = (start) => `/api/matches/${MATCH}/balls?since=${Math.max(0, start - 1 - 120)}&limit=240`;
function onBall(b) {
  if (b.seq <= S.lastSeq) return;
  const no = Math.ceil(b.innings / 2); // a ball always says who batted, which pins down the batting order even if the toss message was missed
  if (battingTeam(b.innings).name !== b.battingTeam) registerBattingFirst(no, b.innings % 2 ? b.battingTeam : fixtureOf(no).teams.find((t) => t.name !== b.battingTeam).name);
  const gap = b.seq > S.lastSeq + 1 && S.lastSeq > 0;
  S.lastSeq = b.seq; S.fresh = b.seq;
  const m = S.m;
  if (m) {
    if (b.innings > m.innings) { if (b.innings % 2 === 1) fetchResults(); m.innings = b.innings; m.matchNo = no; m.toss = null; m.target = b.target; if (b.innings % 2 === 0 && S.inn.length && S.inn[0].over === 0 && b.seq - S.inn[0].seq === S.inn.length) S.prevInn = { key: b.innings, balls: S.inn }; S.inn = []; S.summary = null; S.pick = null; refreshMatch(); }
    if (b.innings === m.innings && !S.inn.some((x) => x.seq === b.seq)) S.inn.push(b);
    S.inn.sort((a, c) => a.seq - c.seq);
    m.score = b.score; if (m.nextOver != null && m.nextOver <= b.over) m.nextOver = b.over + 1 < m.oversLimit ? b.over + 1 : null;
    if (b.score.legalBalls >= m.oversLimit * 6 || b.score.wickets >= 10 || (b.target != null && b.score.runs >= b.target)) setTimeout(refreshMatch, 400 + Math.random() * 1200);
  }
  keepOffline();
  renderMatch(); if (S.route.name === 'match') keepChat(); else if (S.route.name === 'play') playView();
  ballEvents(b);
  if (gap) catchUp();
}
async function catchUp() { try { (await api(`/matches/${MATCH}/balls?since=${S.lastSeq}`)).balls.forEach(onBall); } catch {} }
async function refreshMatch() {
  try { const keep = S.m?.innings; S.m = await api(`/matches/${MATCH}`); learn(S.m); learnOrder(S.m.matchNo, S.m.toss, S.m.battingFirst); if (keep && keep !== S.m.innings) S.inn = S.inn.filter((b) => b.innings === S.m.innings); renderMatch(); if (S.route.name === 'match') keepChat(); } catch (e) { if (!S.m) S.loadErr = e.message; }
}
async function load() {
  S.loading = true; S.loadErr = null;
  try {
    S.m = await api(`/matches/${MATCH}`); learn(S.m); learnOrder(S.m.matchNo, S.m.toss, S.m.battingFirst);
    const r = await api(`/matches/${MATCH}/balls?since=${S.m.inningsStartSeq - 1}`);
    S.inn = r.balls.filter((b) => b.innings === S.m.innings); S.lastSeq = r.lastSeq; S.at = S.m.savedAt ?? Date.now();
    if (S.m.innings % 2 === 0) loadPrev().then(keepOffline, () => {}); else keepOffline(); // the first innings is kept too, for a scorecard with no connection
  } catch (e) { S.loadErr = e.message; }
  S.loading = false; S.fresh = 0;
  const err = $('#scoreErr'); if (err) { err.textContent = S.loadErr ? `Couldn't load the match: ${S.loadErr}` : ''; err.hidden = !S.loadErr; }
  renderHomeBody(); renderMatch(); refreshEta(); refreshNow(); if (S.route.name === 'match') keepChat(); else if (['tickets', 'ask', 'play', 'series', 'event', 'fixtures'].includes(S.route.name)) route(true);
}

/* ---------- websocket with gapless reconnect ---------- */
let ws, retry = 0, heard = 0, timer;
function connect() {
  clearTimeout(timer); if (ws && ws.readyState <= 1) return;
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?matchId=${MATCH}&since=${S.lastSeq}`); // server replays everything after lastSeq first
  S.conn = 'wait'; heard = Date.now(); setBadge();
  ws.onopen = () => { retry = 0; S.conn = 'live'; setBadge(); };
  ws.onmessage = (ev) => {
    heard = S.at = Date.now(); const m = JSON.parse(ev.data);
    if (m.type === 'ball') onBall(m);
    else if (m.type === 'hello') { if (m.lastSeq < S.lastSeq || m.lastSeq > S.lastSeq + 60 || (S.history && m.history !== S.history)) { S.results = null; S.past = null; load(); fetchResults(); } S.history = m.history; } // the server came back with another match history: start again from it
    else if (m.type === 'commentary') { const b = S.inn.find((x) => x.seq === m.seq); if (b) { b.commentary = m.text; S.fresh = 0; if (S.route.name === 'match') keepChat(); } }
    else if (m.type === 'toss') { registerToss(m.matchNo, { winner: m.winner, decision: m.decision }); const stars = S.prefs.pl ? playersIn(m.matchNo) : []; if (stars.length) alertUser(stars.length === 1 ? `${stars[0]} is playing now` : `${stars.length} players you follow are playing now`, fixtureOf(m.matchNo).teams.map((t) => t.name).join(' v '), `s${m.matchNo}`); else if (S.prefs.start && minePass(m.matchNo)) alertUser('Match starting', `${fixtureOf(m.matchNo).teams.map((t) => t.name).join(' v ')}`, `s${m.matchNo}`); if (S.m && S.m.matchNo === m.matchNo) { S.m.toss = m; S.m.battingFirst = battingFirst(m.matchNo).name; renderMatch(); } }
    else if (m.type === 'chat') { if (!S.chat.some((c) => c.id === m.id)) { S.chat.push(m); if (S.route.name === 'match' && S.tab === 'chat') appendChat(m); } }
    else if (m.type === 'chat_removed') { S.chat = S.chat.filter((c) => c.id !== m.id); if (S.route.name === 'match' && S.tab === 'chat') { delete $('#panel').dataset.key; renderPanel(); } }
    else if (m.type === 'fixtures') { const names = JSON.stringify(S.content?.squads); learn(m); if (S.m) S.m.seasons = m.seasons; if (names !== JSON.stringify(S.content?.squads)) { S.results = null; S.past = null; load(); fetchResults(); } if (S.route.name === 'home') renderHomeBody(); else if (!['match', 'result', 'signin', 'account', 'password', 'delete'].includes(S.route.name)) route(true); else if (S.route.name === 'match') { renderMatch(); if (MORE.includes(S.tab) && gone(S.tab)) selectTab(firstTab()); else renderPanel(); } }
    else if (m.type === 'leaderboard') { S.board = m.entries; if (S.user) loadPreds(); repaint('leaderboard'); }
    else if (m.type === 'summary') { S.summary = m; if (S.route.name === 'match' && S.tab === 'scorecard') renderPanel(); }
  };
  ws.onclose = () => { S.conn = 'bad'; setBadge(); timer = setTimeout(connect, Math.min(8000, 500 * 2 ** retry++) + Math.random() * 300); };
  ws.onerror = () => ws.close();
}
/** A phone can lose its signal without the connection being closed. The old one is dropped, and the new one asks for every ball after the last. */
function reconnect(soon = 0) {
  if (ws) { ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null; ws.close(); ws = null; }
  S.conn = 'bad'; setBadge(); clearTimeout(timer); timer = setTimeout(connect, soon);
}
setInterval(() => { paintOffline(); if (!document.hidden && navigator.onLine !== false && ws && ws.readyState <= 1 && !S.content?.paused && Date.now() - heard > 9000) reconnect(); }, 2000); // a ball comes at least every 3 seconds, so silence means the line is dead
addEventListener('offline', () => { if (!resting) reconnect(8000); });
addEventListener('online', () => { retry = 0; if (!resting) reconnect(); });
/* A page left open in the background stops listening after five minutes, and asks for the balls it missed when it is looked at again. */
let resting = false, away = 0;
document.addEventListener('visibilitychange', () => {
  clearTimeout(away);
  if (document.hidden) { away = setTimeout(() => { resting = true; reconnect(); clearTimeout(timer); }, 5 * 60000); return; }
  if (resting || !ws || ws.readyState > 1) { resting = false; retry = 0; clearTimeout(timer); connect(); }
});

/* ---------- tabs ---------- */
const matchNoNow = () => (S.route.name === 'match' ? (S.m ? liveNo() : null) : S.route.no);
/* only a league or a tournament has a points table. Until the schedule has loaded the match's series is not known, so the tab waits */
const inLeague = () => ((S.m || S.results) && matchNoNow() ? seriesOf(matchNoNow()).hasTable : S.route.tab === 'table' ? true : S.route.tab === 'h2h' ? false : null);
const tabList = () => (S.route.name === 'event' ? EVENT_TABS : TABS).filter((t) => !gone(t) && (t === 'table' ? inLeague() === true : t === 'h2h' ? inLeague() === false : true));
const firstTab = () => (tabList().includes('summary') ? 'summary' : 'overview');
/* the live page moves on to the next match by itself, which may be in another kind of series */
function fitTabs() {
  const box = $('#tabs'); if (!box || [...box.children].map((b) => b.dataset.tab).join() === tabList().join()) return;
  renderTabs(tabList()); if (tabList().includes(S.tab) || MORE.includes(S.tab)) markTab(S.tab); else selectTab(firstTab());
}
function markTab(t, focus = false) {
  if (MORE.includes(t)) t = 'summary';
  document.querySelectorAll('[role=tab]').forEach((b) => { const on = b.dataset.tab === t; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; if (on) { b.scrollIntoView({ inline: 'center', block: 'nearest' }); if (focus) b.focus(); } }); setTimeout(tabFade, 350);
}
function selectTab(t, { focus = false, push = true } = {}) {
  if (!tabList().includes(t) && !(S.route.name === 'match' && MORE.includes(t) && !gone(t))) t = firstTab();
  S.tab = t;
  if (push && S.route.name !== 'event') history.replaceState(null, '', S.route.name === 'result' ? `#/result/${S.route.no}/${t}` : `#/match/${t}`);
  markTab(t, focus);
  $('#panel')?.setAttribute('aria-labelledby', `t-${MORE.includes(t) ? 'summary' : t}`);
  if (S.route.name === 'match') { if (t === 'leaderboard') loadBoard(); if (t === 'chat') loadChat(); if (t === 'predict' && S.user) loadPreds(); }
  renderPanel();
}
// A soft fade on the right edge tells people the tab strip scrolls; it goes away once the last tab is in view.
const tabFade = () => { const t = $('#tabs'); if (t) t.classList.toggle('more', t.scrollWidth - t.scrollLeft - t.clientWidth > 4); };
document.addEventListener('scroll', (e) => { if (e.target?.id === 'tabs') tabFade(); }, true);
addEventListener('resize', tabFade);
const go = (t) => { selectTab(t); scrollTo({ top: $('.tabs-wrap').offsetTop - 56 }); };

/* ---------- panels ---------- */
// The predict and leaderboard views live in the match page and, in full, on the Play page.
function repaint(tab) { if (S.route.name === 'play' && (tab === 'predict' || tab === 'leaderboard')) playView(); else if (S.route.name === 'match' && S.tab === tab) renderPanel(); }
function keepChat() {
  const p = $('#panel'); if (S.route.name === 'match' && S.tab in STILL && p?.firstChild && p.dataset.key === panelKey()) return;
  renderPanel();
}
function renderPanel() {
  const p = $('#panel'); if (!p) return; if (S.tab === 'graphs' && keepGraphs(p)) return; p.replaceChildren(); delete p.dataset.key;
  if (S.route.name === 'event') return S.tab === 'h2h' ? h2hPanel(p) : S.tab === 'table' ? tablePanel(p) : S.tab === 'tickets' ? ticketsPanel(p, S.route.no) : S.tab === 'squads' ? squadsPanel(p, S.route.no) : overviewPanel(p, S.route.no);
  if (S.route.name === 'result') {
    if (S.tab === 'overview') return overviewPanel(p, S.route.no);
    if (S.tab === 'table') return tablePanel(p);
    if (S.tab === 'h2h') return h2hPanel(p);
    if (S.tab === 'squads') return squadsPanel(p, S.route.no);
    if (!S.past) return p.append(skel());
    const past = S.past.balls, mine = past[S.past.sel], limit = S.m?.oversLimit ?? 5;
    if (S.tab === 'stats') { const sides = S.past.r.teams.map((t) => teamBy(t.name) ?? unknownTeam(t.name)); overChart(p, past, sides, limit); sideBySide(p, past, sides, limit); inningsSwitch(p); partnershipCards(p, mine, sides[S.past.sel].name); return p.append(factsCard(mine, limit), ...trackCards(mine)); }
    if (S.tab === 'graphs') return graphsPanel(p);
    if (S.tab === 'summary') return resultSummary(p);
    inningsSwitch(p);
    if (S.tab === 'commentary') return commentaryList(p, S.past.balls[S.past.sel]);
    return scorecardCards(p, S.past.cards[S.past.sel], false);
  }
  if (S.loading) return p.append(h('div', { 'aria-busy': 'true', 'aria-label': 'Loading' }, h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' })));
  if (S.loadErr && !S.m) return p.append(errBox(`Couldn't load the match: ${S.loadErr}`, async () => { await load(); }));
  p.dataset.key = panelKey();
  if (MORE.includes(S.tab)) p.append(h('div', { class: 'more-head' }, h('button', { type: 'button', class: 'link', onclick: () => go('summary') }, 'Back to Summary'), h('h2', {}, TAB_NAME[S.tab])));
  ({ overview: (q) => overviewPanel(q, liveNo()), squads: (q) => squadsPanel(q, liveNo()), summary: livePanel, stats: statsPanel, graphs: graphsPanel, table: tablePanel, h2h: h2hPanel, scorecard: scorecardPanel, commentary: (q) => commentaryList(q, S.inn), predict: predictPanel, leaderboard: boardPanel, chat: chatPanel, ask: askPanel })[S.tab](p);
}
const card = (title, body, link) => h('section', { class: 'card' }, title ? h('div', { class: 'card-h' }, h('span', {}, title), link) : null, body);
const th = (...c) => h('tr', {}, c.map((x) => h('th', {}, x)));

function commentaryRow(b, brief = false) {
  return h('article', { class: `c-row${b.seq === S.fresh ? ' fresh' : ''}` }, h('div', { class: 'c-ball' }, `${b.over}.${b.ball}`, ballEl(b)),
    h('p', { class: 'c-text' }, b.commentary, brief === true ? null : h('small', {}, `${b.bowler} to ${b.batter}`)));
}

/* ---------- live insights: win probability, projection, partnership, over by over ---------- */
const tile = (v, k) => h('div', { class: 'tile' }, h('b', {}, v), h('span', {}, k));
function insightCards(p, c) {
  const m = S.m, t = c.total, bat = battingTeam(m.innings), other = fixtureOf(liveNo()).teams.find((x) => x.name !== bat.name);
  const st = { runs: t.runs, wickets: t.wickets, legal: t.legalBalls, target: m.target, oversLimit: m.oversLimit };
  if (!S.inn.length) return;
  const w = winProbability(st);
  p.append(card('Win probability', h('div', { class: 'card-b' },
    h('div', { class: 'win-row' }, h('span', {}, h('i', { class: 'dot a' }), bat.short, h('b', {}, `${w}%`)), h('span', {}, h('b', {}, `${100 - w}%`), other.short, h('i', { class: 'dot b' }))),
    h('div', { class: 'win-bar', role: 'img', 'aria-label': `${bat.name} ${w} percent, ${other.name} ${100 - w} percent` }, h('i', { class: 'a', style: `width:${w}%` }), h('i', { class: 'b', style: `width:${100 - w}%` })),
    h('p', { class: 'fine', style: 'padding:8px 0 0' }, 'A model: the rest of the match is played out 400 times from this exact position.'))));
  const left = m.oversLimit * 6 - t.legalBalls;
  if (m.target != null) {
    const need = Math.max(0, m.target - t.runs);
    p.append(card('The chase', h('div', { class: 'tiles', style: 'padding:12px 16px 16px' }, tile(String(need), `runs needed from ${left} balls`), tile(left ? (need / (left / 6)).toFixed(2) : '–', 'required run rate'), tile(Number(t.runRate).toFixed(2), 'current run rate'), tile(String(10 - t.wickets), 'wickets in hand'))));
  } else {
    const pj = projectedScore(st);
    p.append(card('Projected score', h('div', { class: 'tiles', style: 'padding:12px 16px 16px' }, tile(pj.atCurrentRate == null ? '–' : String(pj.atCurrentRate), 'at the current rate'), tile(String(pj.expected), 'expected from here'), tile(Number(t.runRate).toFixed(2), 'current run rate'), tile(String(10 - t.wickets), 'wickets in hand'))));
  }
}
/* the first innings of this match, fetched once when the chase needs it */
async function loadPrev() {
  const m = S.m, key = m.innings; if (S.prevInn?.key === key) return S.prevInn.balls;
  const bl = (await api(prevUrl(m.inningsStartSeq).slice(4))).balls;
  S.prevInn = { key, balls: bl.filter((b) => b.innings === key - 1) }; return S.prevInn.balls;
}
const prevBalls = () => (S.prevInn?.key === S.m.innings ? S.prevInn.balls : null);
function liveStory(p, prev) {
  if (!prev?.length) return; const no = liveNo();
  p.append(matchStory(prev, S.inn, fixtureOf(no).teams.slice().sort((x) => (x.name === battingFirst(no).name ? -1 : 1)), S.m.oversLimit, true));
}
const subHead = (t, note) => h('div', { class: 'sub-h' }, h('h2', {}, t), note ? (note.nodeType ? note : h('span', {}, note)) : null);
function partnershipCards(p, balls, team) {
  p.append(subHead('Partnerships', team));
  const all = partnerships(balls); if (!all.length) return p.append(card(null, h('div', { class: 'empty' }, 'Partnerships appear with the first ball.')));
  p.append(h('section', { class: 'card' }, all.reverse().map((x) => {
    const [a, b] = x.batters, who = (z, cls) => h('span', { class: cls }, z ? h('a', { class: 'plink', href: `#/player/${encodeURIComponent(z.name)}` }, shortName(z.name)) : '');
    return h('div', { class: 'stand' }, h('div', { class: 'stand-t' }, who(a), h('b', {}, `${x.runs}${x.unbroken ? '*' : ''} `, h('small', {}, `(${plural(x.balls, 'ball')})`)), who(b, 'r')),
      h('div', { class: 'stand-bar', 'aria-hidden': 'true' }, a?.runs || b?.runs ? [h('i', { style: `flex:${a?.runs ?? 0}` }), h('i', { class: 'b', style: `flex:${b?.runs ?? 0}` })] : null),
      h('div', { class: 'stand-r' }, h('span', {}, a ? plural(a.runs, 'run') : ''), h('span', {}, b ? plural(b.runs, 'run') : '')));
  })));
}
function overChart(p, inns, sides, limit) {
  const ovs = inns.map((b) => overByOver(b)), max = Math.max(8, ...ovs.flat().map((o) => o.runs)), at = (k, i) => ovs[k].find((o) => o.over === i);
  const bar = (o, k) => h('div', { class: `ob s${k}` }, h('b', {}, o ? o.runs : ''), h('i', { style: `height:${o ? Math.max(2, (o.runs / max) * 126) : 0}px` }));
  const cur = S.route.name === 'match' ? ovs[inns.length - 1].at(-1) : null, left = cur ? 6 - cur.legal : 0, bat = sides[inns.length - 1];
  p.append(subHead('Runs in each over'), h('section', { class: 'card ochart' }, h('div', { class: 'okey' }, inns.map((_, k) => h('span', {}, h('i', { class: `s${k}` }), sides[k].name))),
    h('div', { class: 'obars', role: 'img', 'aria-label': ovs.map((o, k) => `${sides[k].name}: ${o.map((x) => x.runs).join(', ') || 'no overs yet'}`).join('. ') }, Array.from({ length: limit }, (_, i) => h('div', { class: 'ocol' }, h('div', { class: 'opair' }, inns.map((_, k) => bar(at(k, i), k))), h('span', {}, `${i + 1}`)))),
    left > 0 ? h('p', { class: 'onote' }, `${bat.name} have ${plural(left, 'ball')} left in over ${cur.over + 1}.`) : null));
}
function sideBySide(p, inns, sides, limit) {
  const f = inns.map((b) => { const x = inningsFacts(b, limit), legal = b.filter((y) => y.legal).length, runs = b.reduce((n, y) => n + y.total, 0); return { rr: legal ? ((runs / legal) * 6).toFixed(2) : '–', ...x }; });
  const rows = [['Run rate', 'rr'], ['Fours', 'fours'], ['Sixes', 'sixes'], ['Extras', 'extras']];
  p.append(subHead('Side by side'), h('section', { class: 'card' }, h('table', { class: 'mt vs', 'aria-label': 'Teams side by side' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, sides[0].name), h('td', {}), h('th', { scope: 'col' }, sides[1].name))),
    h('tbody', {}, rows.map(([n, k]) => h('tr', {}, h('td', {}, f[0][k]), h('th', { scope: 'row' }, n), h('td', {}, f[1]?.[k] ?? '–')))))));
}
function graphData() {
  if (S.route.name === 'result') return { key: `r${S.past.no}`, inns: S.past.balls, sides: S.past.r.teams.map((t) => teamBy(t.name) ?? unknownTeam(t.name)), limit: S.m?.oversLimit ?? 5 };
  const m = S.m, chase = m.innings % 2 === 0, prev = chase ? prevBalls() : null, no = liveNo(), first = battingFirst(no);
  if (chase && !prev) loadPrev().then(() => { if (S.route.name === 'match' && S.tab === 'graphs') renderPanel(); }).catch(() => {});
  return { key: `m${no}`, live: true, inns: chase ? [prev ?? [], S.inn] : [S.inn], sides: [first, fixtureOf(no).teams.find((x) => x !== first)], limit: m.oversLimit };
}
const withWin = (d) => ({ ...d, win: () => winTimeline(d.inns[0], d.inns[1] ?? [], d.limit) });
function graphsPanel(p) { const d = graphData(); p.graphs = { key: d.key, ...createGraphs(h, withWin(d)) }; p.append(p.graphs.root); }
/* a new ball redraws the graphs in place, so a fan's finger, place and open sections stay put */
function keepGraphs(p) {
  if (!p.graphs || p.firstChild !== p.graphs.root || (S.route.name === 'result' ? !S.past : !S.m || S.loading)) return false;
  const d = graphData(); if (d.key !== p.graphs.key) return false; p.graphs.update(withWin(d)); return true;
}
function statsPanel(p) {
  const m = S.m, chase = m.innings % 2 === 0, prev = chase ? prevBalls() : null, no = liveNo(), first = battingFirst(no), sides = [first, fixtureOf(no).teams.find((x) => x !== first)];
  if (chase && !prev) loadPrev().then(() => { if (S.route.name === 'match' && S.tab === 'stats') renderPanel(); }).catch(() => {});
  const inns = chase ? [prev ?? [], S.inn] : [S.inn];
  partnershipCards(p, S.inn, battingTeam(m.innings).name);
  overChart(p, inns, sides, m.oversLimit); sideBySide(p, inns, sides, m.oversLimit);
  insightCards(p, sc()); if (chase) liveStory(p, prev);
  p.append(factsCard(S.inn, m.oversLimit), ...trackCards(S.inn));
}
/* ---------- the two tables every match screen shares ---------- */
const avatar = (n, side) => h('span', { class: `pav s${side}`, 'aria-hidden': 'true' }, n.split(' ').map((w) => w[0]).slice(0, 2).join(''));
const real = () => S.route.name === 'real', nameOf = (n) => (real() ? n : shortName(n)); // real names stay as the record has them
const markOf = (n, team) => { if (real()) return null; const x = lineup(team).find((p) => p.name === n); return x ? (x.captain ? '(c)' : x.keeper ? '(wk)' : null) : null; };
const nameCell = (n, sub, mark) => h('th', { scope: 'row' }, h('div', { class: 'pcell' }, h('div', {}, real() ? h('span', {}, n) : h('a', { class: 'plink', href: `#/player/${encodeURIComponent(n)}`, 'aria-label': mark ? `${n}, ${mark === '(c)' ? 'captain' : 'wicketkeeper'}` : n }, shortName(n), mark ? h('span', { class: 'pmark' }, `\u00a0${mark}`) : null), sub ? h('small', {}, sub) : null)));
const mtable = (cls, label, heads, rows, none) => h('section', { class: 'card' }, h('table', { class: `mt ${cls}`, 'aria-label': label }, h('thead', {}, h('tr', {}, heads.map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, rows.length ? rows : h('tr', {}, h('td', { colspan: heads.length, class: 'empty' }, none)))));
/* an innings number of the T20 schedule, or the two sides themselves for a Test */
const sidesIn = (inn) => (typeof inn === 'number' ? { bat: battingTeam(inn), bowl: bowlingTeam(inn) } : inn);
const batTable = (label, list, inn, live) => mtable('bat', label, ['Batter', 'R', 'B', '4s', '6s', 'SR'], list.map((b) => h('tr', { class: b.out ? '' : 'on' }, nameCell(b.name, b.out ? (real() ? b.how : shortHow(b.how, sidesIn(inn).bowl.players)) : live && b.onStrike ? 'on strike' : 'not out', markOf(b.name, sidesIn(inn).bat)), [`${b.runs}${b.out ? '' : '*'}`, b.balls, b.fours, b.sixes, b.strikeRate.toFixed(1)].map((v) => h('td', {}, v)))), 'Waiting for the innings to start');
const bowlTable = (label, list, inn, on) => mtable('bowl', label, ['Bowler', 'O', 'R', 'W', 'Econ'], list.map((x) => h('tr', { class: on(x) ? 'on' : '' }, nameCell(x.name), [x.overs, x.runs, x.wickets, x.economy.toFixed(1)].map((v) => h('td', {}, v)))), 'No balls bowled yet');
const thisOver = () => { const last = S.inn.at(-1); return { last, balls: last ? S.inn.filter((b) => b.over === last.over) : [] }; };
function overCard(p) {
  const { last: lastBall, balls: over } = thisOver();
  const slots = Array.from({ length: lastBall ? Math.max(0, 6 - over.filter((b) => b.legal).length) : 6 }, () => h('span', { class: 'ball slot', 'aria-hidden': 'true' }));
  p.append(h('section', { class: 'card line-card' }, h('span', {}, lastBall ? `Over ${lastBall.over + 1}` : 'This over'), h('div', { class: `balls${over.length + slots.length > 6 ? ' tight' : ''}` }, over.map(ballEl), slots)));
}
function livePanel(p) {
  const c = sc(), inn = S.m.innings, last = S.inn.at(-1), names = [];
  p.append(batTable('Batters at the crease', c.batting.filter((b) => b.atCrease), inn, true));
  const pt = partnership(S.inn);
  if (last) p.append(h('section', { class: 'card line-card part-now' }, h('span', {}, 'Current partnership'), h('b', {}, `${pt.runs} (${plural(pt.balls, 'ball')})`)));
  for (const b of [...S.inn].reverse()) { if (!names.includes(b.bowler)) names.push(b.bowler); if (names.length === 2) break; }
  p.append(bowlTable('Bowlers', names.map((n) => c.bowling.find((y) => y.name === n)), inn, (x) => x.name === last.bowler));
  overCard(p);
  const joins = [['predict', 'trophy'], ['leaderboard', 'rank'], ['chat', 'send'], ['ask', 'ai']].filter(([t]) => !gone(t));
  if (joins.length) p.append(h('nav', { class: 'join', 'aria-label': 'Join in' }, joins.map(([t, i]) => h('button', { type: 'button', onclick: () => go(t) }, icon(i), TAB_NAME[t]))));
  const recent = [...S.inn].reverse().slice(0, 5);
  p.append(subHead('Commentary'), card(null, recent.length ? h('div', {}, recent.map((b) => commentaryRow(b, true)), h('button', { class: 'link more-link', onclick: () => go('commentary') }, 'Full commentary')) : h('div', { class: 'empty' }, 'Commentary appears with the first ball.')));
}

/* ---------- wagon wheel and pitch map (simulated direction, line and length) ---------- */
const svgBox = (cls, label, inner, vb) => { const d = h('div', { class: cls }); d.innerHTML = `<svg viewBox="${vb}" role="img" aria-label="${label}">${inner}</svg>`; return d; };
function wagonCard(balls) {
  const names = [...new Set(balls.map((b) => b.batter))]; let who = null;
  const wrap = h('div'), sel = h('select', { class: 'sel', 'aria-label': 'Batter', onchange: (e) => { who = e.target.value || null; draw(); } }, h('option', { value: '' }, 'All batters'), names.map((n) => h('option', { value: n }, n)));
  const col = (r) => (r >= 6 ? '#d3122e' : r === 4 ? '#2b3a78' : '#9aa3c7');
  function draw() {
    const shots = wagonShots(balls, who), runs = shots.reduce((n, x) => n + x.runs, 0);
    const lines = shots.map((x) => { const a = (x.angle * Math.PI) / 180, d = Math.min(x.dist, 1.15) * 96; return `<line x1="0" y1="0" x2="${(Math.sin(a) * d).toFixed(1)}" y2="${(-Math.cos(a) * d).toFixed(1)}" stroke="${col(x.runs)}" stroke-width="${x.runs >= 4 ? 2 : 1.2}" stroke-linecap="round" opacity=".9"/>`; }).join('');
    const f = `<circle r="100" class="wf-rope"/><circle r="58" class="wf-ring"/><rect x="-4" y="-14" width="8" height="28" rx="2" class="wf-pitch"/>`;
    wrap.replaceChildren(svgBox('wagon', `Wagon wheel: ${shots.length} scoring shots for ${runs} runs`, f + lines, '-108 -108 216 216'),
      h('div', { class: 'legend' }, [['#2b3a78', 'Four'], ['#d3122e', 'Six'], ['#9aa3c7', '1 to 3']].map(([c, t]) => h('span', {}, h('i', { style: `background:${c}` }), t))),
      h('p', { class: 'fine', style: 'padding:6px 0 0' }, `${plural(shots.length, 'scoring shot')}, ${runs} runs. Simulated: the feed records no shot direction, so each is placed by a fixed formula.`));
  }
  draw(); return card('Wagon wheel', h('div', { class: 'card-b' }, sel, wrap));
}
function pitchCard(balls) {
  const m = pitchMap(balls), pts = m.points.map((x) => { const cx = 60 + x.line * 24, cy = 182 - x.length * 164; return x.wicket ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5" class="pm-w"/>` : `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${x.runs >= 4 ? 4 : 3}" fill="${x.runs >= 4 ? '#ee1d3a' : x.runs === 0 ? '#9aa3c7' : '#5f78d6'}" opacity=".85"/>`; }).join('');
  const bands = [[0.18, 'Yorker'], [0.45, 'Full'], [0.75, 'Good length'], [1, 'Short']].map(([t, n], i, a) => { const y0 = 182 - t * 164, y1 = 182 - (i ? a[i - 1][0] : 0) * 164; return `<rect x="30" y="${y0.toFixed(1)}" width="60" height="${(y1 - y0).toFixed(1)}" class="pm-b${i % 2}"/><text x="94" y="${((y0 + y1) / 2 + 3).toFixed(1)}" class="pm-t">${n}</text>`; }).join('');
  const svg = `<rect x="30" y="10" width="60" height="180" rx="3" class="pm-pitch"/>${bands}<path d="M54 184h12M54 188h12" class="pm-st"/><text x="30" y="204" class="pm-t">Off</text><text x="90" y="204" class="pm-t" text-anchor="end">Leg</text>${pts}`;
  return card('Pitch map', h('div', { class: 'card-b pitch-row' }, svgBox('pitch', `Pitch map of ${m.points.length} deliveries`, svg, '0 0 150 210'),
    h('div', { class: 'zones' }, Object.entries(m.zones).map(([z, n]) => h('div', {}, h('b', {}, String(n)), h('span', {}, z))), h('p', { class: 'fine', style: 'padding:6px 0 0' }, 'Red ring marks a wicket. Simulated, like the wagon wheel.'))));
}
/* ---------- match story: win probability after every ball ---------- */
function matchStory(first, second, [a, b], oversLimit, live = false) {
  const t = winTimeline(first, second, oversLimit), n = Math.max(1, oversLimit * 12), W = 300, H = 130, x = (i) => ((i / Math.max(t.length - 1, n)) * W).toFixed(1), y = (p) => (H - (p / 100) * H).toFixed(1);
  const path = t.map((pt, k) => `${k ? 'L' : 'M'}${x(pt.i)} ${y(pt.p)}`).join(''), last = t.at(-1), end = x(last.i), mid = y(50);
  const split = x(first.length), moments = keyMoments(t, 3);
  const dots = t.filter((pt) => pt.ball?.wicket).map((pt) => `<circle cx="${x(pt.i)}" cy="${y(pt.p)}" r="3.2" class="st-w"/>`).join('');
  const svg = `<defs><clipPath id="stUp"><rect x="0" y="0" width="${W}" height="${mid}"/></clipPath><clipPath id="stDn"><rect x="0" y="${mid}" width="${W}" height="${H}"/></clipPath></defs>
    <path d="${path}L${end} ${mid}L0 ${mid}Z" class="st-a" clip-path="url(#stUp)"/><path d="${path}L${end} ${mid}L0 ${mid}Z" class="st-b" clip-path="url(#stDn)"/>
    <line x1="0" y1="${mid}" x2="${W}" y2="${mid}" class="st-mid"/><line x1="${split}" y1="0" x2="${split}" y2="${H}" class="st-split"/>
    <path d="${path}" class="st-line"/>${dots}<circle cx="${end}" cy="${y(last.p)}" r="4" class="st-now"/>`;
  const verb = (m) => { const bl = m.ball; return bl.wicket ? `${bl.dismissed ?? bl.batter} out, bowled by ${bl.bowler}` : bl.runs >= 4 ? `${bl.batter} hits ${bl.runs === 6 ? 'a six' : 'a four'} off ${bl.bowler}` : `${bl.batter} scores ${bl.runs}`; };
  const who = (m) => (m.delta > 0 ? a : b);
  return card('Match story', h('div', { class: 'card-b' },
    h('div', { class: 'win-row' }, h('span', {}, h('i', { class: 'dot a' }), a.short), h('span', {}, b.short, h('i', { class: 'dot b' }))),
    svgBox('mstory', `Win probability through the match for ${a.name}, now ${last.p} percent`, svg, `0 0 ${W} ${H}`),
    h('div', { class: 'st-axis' }, h('span', {}, 'Start'), h('span', {}, `${a.short} innings`), h('span', {}, live ? 'Now' : 'End')),
    moments.length ? h('div', { class: 'moments' }, h('h3', {}, 'Key moments'), moments.map((m) => h('div', { class: 'moment' }, h('b', {}, `${m.delta > 0 ? '+' : '−'}${Math.round(Math.abs(m.delta))}`), h('div', {}, h('span', {}, verb(m)), h('small', {}, `Innings ${m.innings}, over ${m.ball.over + 1} · swung it to ${who(m).short}`))))) : null,
    h('p', { class: 'fine', style: 'padding:8px 0 0' }, `${a.short}'s chance of winning after each ball. Modelled, not predicted.`)));
}
const trackCards = (balls) => (balls.length ? [wagonCard(balls), pitchCard(balls)] : []);
const factsCard = (balls, m, title = 'Match facts') => {
  const f = inningsFacts(balls, m);
  return card(title, h('div', { class: 'tiles', style: 'padding:12px 16px 16px' }, tile(`${f.powerplay.runs}/${f.powerplay.wickets}`, `powerplay (${plural(f.powerplay.overs, 'over')})`), tile(`${f.dotPct}%`, 'dot balls'), tile(`${f.boundaryPct}%`, 'balls hit for four or six'), tile(`${f.fours} · ${f.sixes}`, 'fours · sixes'), tile(String(f.extras), 'extras')));
};
function resultSummary(p) {
  const { r, balls } = S.past, pm = playerOfMatch(balls[0], balls[1]);
  if (!off('voice')) p.append(card('AI match summary', recapPlayer(r))); if (!off('recap')) p.append(reportCard(r));
  p.append(card('Player of the match', h('div', { class: 'card-b potm' }, h('span', { class: 'potm-av' }, initial(pm.name)), h('div', {}, h('b', {}, plink(pm.name)), h('span', {}, pm.line || 'Best all-round contribution')))));
  p.append(matchStory(balls[0], balls[1], r.teams.map((t) => TEAMS.find((x) => x.name === t.name) ?? { name: t.name, short: t.name.slice(0, 3).toUpperCase() }), S.m?.oversLimit ?? 5));
}
function scorecardPanel(p) {
  const m = S.m, chase = m.innings % 2 === 0, bat = battingTeam(m.innings), other = fixtureOf(liveNo()).teams.find((t) => t.name !== bat.name);
  if (S.cardOf?.inn !== m.innings) S.cardOf = { inn: m.innings, other: false };
  const pick = (t, o) => h('button', { class: 'inns-b', type: 'button', 'aria-pressed': S.cardOf.other === o, onclick: () => { S.cardOf.other = o; renderPanel(); document.querySelectorAll('.inns-b')[o ? 1 : 0]?.focus({ preventScroll: true }); } }, t.name);
  p.append(h('div', { class: 'innsw', role: 'group', 'aria-label': 'Innings' }, pick(bat, false), pick(other, true)));
  if (!S.cardOf.other) scorecardCards(p, sc());
  else if (!chase) p.append(card(null, h('div', { class: 'empty' }, `${other.name} bat after this innings.`)));
  else if (prevBalls()) scorecardCards(p, buildScorecard(prevBalls(), m.innings - 1, creaseOf(prevBalls(), m.innings - 1)), false);
  else { const slot = skel(); p.append(slot); loadPrev().then(() => { if (S.route.name === 'match' && S.tab === 'scorecard') renderPanel(); }).catch((e) => slot.isConnected && slot.replaceWith(errBox(`Couldn't load that innings: ${e.message}`, renderPanel))); }
  if (S.summary && S.summary.innings === m.innings - 1) p.append(card(`Innings ${S.summary.innings} summary`, h('div', { class: 'card-b' }, h('p', { style: 'margin:0 0 8px' }, S.summary.summary), h('ul', { style: 'margin:0;padding-left:20px' }, S.summary.highlights.map((x) => h('li', {}, x))))));
}
function scorecardCards(p, c, live = true) {
  const t = c.total, row = (title, text) => h('section', { class: 'card note-card' }, h('b', {}, title), h('p', {}, text));
  p.append(batTable(`${c.battingTeam} batting`, c.batting, c.sides ?? c.innings, live));
  p.append(h('section', { class: 'card tot-card' }, h('span', {}, 'Extras'), h('span', {}, `${c.extras.total}`, c.extras.total ? ` (${plural(c.extras.wides, 'wide')}, ${plural(c.extras.noBalls, 'no-ball')}${c.extras.byes ? `, ${plural(c.extras.byes, 'bye')}` : ''}${c.extras.legByes ? `, ${plural(c.extras.legByes, 'leg bye')}` : ''})` : ''), h('b', {}, 'Total'), h('b', {}, `${t.runs}/${t.wickets}${t.declared ? ' dec' : ''} (${t.overs} overs)`)));
  if (c.yetToBat.length) p.append(row(live ? 'Yet to bat' : 'Did not bat', c.yetToBat.join(', ')));
  if (c.fallOfWickets.length) p.append(row('Fall of wickets', c.fallOfWickets.map((f) => `${f.runs}-${f.wicket} (${nameOf(f.batter)}, ${f.over} ov)`).join(', ')));
  p.append(bowlTable(`${c.bowlingTeam} bowling`, c.bowling, c.innings, (x) => x.wickets > 0));
}

function commentaryList(p, balls) {
  if (!balls.length) return p.append(card(null, h('div', { class: 'empty' }, 'Commentary appears with the first ball.')));
  const groups = new Map();
  for (const b of balls) { if (!groups.has(b.over)) groups.set(b.over, []); groups.get(b.over).push(b); }
  for (const over of [...groups.keys()].reverse()) {
    const bs = groups.get(over), done = bs.filter((b) => b.legal).length >= 6, runs = bs.reduce((a, b) => a + b.total, 0), end = bs.at(-1).score;
    p.append(h('section', { class: 'card' }, h('div', { class: 'c-over' }, h('span', {}, `Over ${over + 1}${done || S.route.name === 'result' ? '' : ' (in progress)'}`), h('span', {}, `${plural(runs, 'run')} · ${end.runs}/${end.wickets}`)), h('div', {}, [...bs].reverse().map((b) => commentaryRow(b)))));
  }
}

function predictPanel(p) {
  const m = S.m, c = battingTeam(m.innings);
  if (m.nextOver == null) p.append(subHead('Predict the next over'), emptyCard('No over left to predict in this innings. The next innings opens in a moment.'));
  else {
    const mine = S.preds.find((x) => x.innings === m.innings && x.over === m.nextOver);
    const msg = h('p', { class: 'msg-line', role: 'status', 'aria-live': 'polite' }, mine ? `Locked in: ${mine.bucket.replace('-', '–')} runs. Good luck!` : '');
    const opts = h('div', { class: 'opts', role: 'radiogroup', 'aria-label': 'Runs in the next over' });
    for (const [bk, tag] of [['0-5', 'A quiet over'], ['6-10', 'A decent over'], ['11+', 'A big over']]) opts.append(h('button', { class: 'opt', type: 'button', role: 'radio', 'aria-checked': mine ? mine.bucket === bk : S.pick === bk, disabled: !!mine, onclick: () => { S.pick = bk; repaint('predict'); } }, h('b', {}, `${bk.replace('-', '–')} runs`), h('span', {}, tag)));
    const btn = h('button', { class: 'btn primary block', disabled: S.user ? !S.pick || !!mine : false, onclick: async () => {
      if (!S.user) return openAuth();
      btn.disabled = true;
      try { await api(`/matches/${MATCH}/predictions`, { method: 'POST', body: { innings: m.innings, over: m.nextOver, bucket: S.pick } }); toast('Prediction locked in'); await loadPreds(); }
      catch (e) { msg.textContent = e.status === 409 ? 'Too late, or you already predicted this over.' : e.message; btn.disabled = false; }
    } }, S.user ? 'Lock my prediction' : 'Sign in to predict');
    p.append(subHead(`How many runs in over ${m.nextOver + 1}?`, `${c.name} batting`), h('section', { class: 'card opts-c' }, opts, h('div', { class: 'pts' }, h('span', {}, h('b', {}, '+10'), ' right'), h('span', {}, h('b', {}, '+3'), ' one away')), btn, msg), footNote('One prediction per over. It locks the moment the over starts.'));
  }
  if (S.user) p.append(subHead('Your predictions'), mtable('preds', 'Your predictions', ['Over', 'Your pick', 'Points'], S.preds.slice(0, 8).map((x) => h('tr', {}, h('th', { scope: 'row' }, `Over ${x.over + 1}`), h('td', {}, `${x.bucket.replace('-', '–')} runs`), h('td', { class: x.scored && x.points ? 'got' : '' }, x.scored ? `+${x.points}` : 'Pending'))), 'No predictions yet. Make your first one above.'));
}
async function loadPreds() { if (!S.user) return; try { S.preds = (await api(`/matches/${MATCH}/predictions/me`)).predictions; repaint('predict'); } catch {} }

function boardPanel(p) {
  const onMatch = S.route.name === 'match', me = S.user && S.board?.find((e) => e.userId === S.user.id);
  if (onMatch && me) p.append(h('section', { class: 'card place' }, h('span', {}, h('small', {}, 'Your place'), h('b', {}, `${ordinal(me.rank)} of ${S.board.length}`)), val(plural(me.points, 'point'))));
  p.append(subHead('Leaderboard', 'Points in this match'));
  if (!S.board) return p.append(h('div', { class: 'skeleton' }));
  p.append(S.board.length ? listCard(S.board.map((e) => { const mine = e === me; return h('div', { class: `li${mine ? ' me' : ''}` }, h('span', { class: `rank${e.rank < 4 ? ' top' : ''}` }, e.rank), avatar(e.name, mine ? 1 : 0), h('span', { class: 'li-m' }, h('b', {}, e.name + (mine ? ' (you)' : '')), h('small', {}, plural(e.predictions, 'prediction'))), val(`${e.points} pts`)); }))
    : emptyCard('No predictions yet. Be the first on the board.'));
  if (onMatch) p.append(h('button', { class: 'btn primary block', type: 'button', onclick: () => go('predict') }, 'Predict the next over'));
}
async function loadBoard() { try { S.board = (await api(`/matches/${MATCH}/leaderboard`)).leaderboard; } catch { S.board = []; } repaint('leaderboard'); }

const bubble = (m) => { const mine = S.user && m.userId === S.user.id; return h('div', { class: `bub${mine ? ' mine' : ''}` }, mine ? null : avatar(m.name, 0), h('div', { class: 'bub-b' }, mine ? null : h('span', { class: 'who' }, m.name), h('p', {}, document.createTextNode(m.text))), h('time', {}, clock(m.ts))); };
function appendChat(m) { const l = $('#chatList'); if (!l) return; l.querySelector('.empty')?.remove(); const stick = l.scrollTop + l.clientHeight >= l.scrollHeight - 48; l.append(bubble(m)); if (stick) l.scrollTop = l.scrollHeight; }
function chatPanel(p) {
  const list = h('div', { class: 'chat', id: 'chatList', role: 'log', 'aria-live': 'polite', 'aria-label': 'Fan chat' });
  if (!S.chat.length) list.append(h('p', { class: 'empty' }, 'No messages yet. Start the conversation.')); else S.chat.slice(-60).forEach((m) => list.append(bubble(m)));
  const err = h('p', { class: 'error', role: 'alert', hidden: true, style: 'margin:0 16px 12px' });
  const input = h('input', { id: 'chatIn', maxlength: '280', placeholder: S.user ? 'Type a message' : 'Sign in to join the chat', 'aria-label': 'Chat message', autocomplete: 'off', disabled: !S.user });
  const form = h('form', { class: 'composer', onsubmit: async (e) => {
    e.preventDefault(); const text = input.value.trim(); if (!text) return; err.hidden = true;
    try { await api(`/matches/${MATCH}/chat`, { method: 'POST', body: { text } }); input.value = ''; }
    catch (x) { err.textContent = x.status === 422 ? 'That message was blocked by moderation. Please keep it friendly.' : x.status === 429 ? `You're sending too fast. Try again in ${x.retry || 'a few'} seconds.` : x.message; err.hidden = false; }
  } }, input, S.user ? h('button', { class: 'send', type: 'submit', 'aria-label': 'Send message' }, icon('send')) : h('button', { class: 'btn primary', type: 'button', onclick: openAuth }, 'Sign in'));
  p.append(h('section', { class: 'card' }, list, err, form));
  requestAnimationFrame(() => (list.scrollTop = list.scrollHeight));
}
async function loadChat() { try { const r = await api(`/matches/${MATCH}/chat`); const ids = new Set(S.chat.map((c) => c.id)); S.chat = [...r.messages.filter((x) => !ids.has(x.id)), ...S.chat].sort((a, b) => a.id - b.id); } catch {} if (S.route.name === 'match' && S.tab === 'chat') renderPanel(); }

const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
const MIC_ERRORS = { 'not-allowed': 'The microphone is blocked. Allow it for this site in your browser settings', 'service-not-allowed': 'Voice is switched off in this browser. Type your question instead', 'no-speech': 'Nothing was heard. Tap the microphone and try again', 'audio-capture': 'No microphone was found', network: 'Voice needs an internet connection' };
/** Tap to speak, tap again to stop. The words appear in the box while they are spoken, and are asked when the speaker stops. */
function micButton(input, onSaid) {
  let r = null; const hint = input.placeholder, btn = h('button', { class: 'mic', type: 'button', 'aria-pressed': 'false', 'aria-label': 'Ask by voice' }, icon('mic'));
  const face = (on) => { btn.setAttribute('aria-pressed', on); input.placeholder = on ? 'Listening…' : hint; }, leave = () => r?.abort();
  btn.onclick = () => {
    if (r) return r.stop();
    let said = ''; const me = r = new Rec(); me.lang = 'en-IN'; me.interimResults = true; window.speechSynthesis?.cancel();
    me.onresult = (e) => { said = [...e.results].map((x) => x[0].transcript).join(' ').trim(); input.value = said; };
    me.onerror = (e) => { said = ''; input.value = ''; if (e.error !== 'aborted') toast(MIC_ERRORS[e.error] ?? 'Voice did not work. Type your question instead'); };
    me.onend = () => { r = null; face(false); removeEventListener('hashchange', leave); if (said) onSaid(said); };
    try { me.start(); face(true); addEventListener('hashchange', leave); } catch { r = null; toast('Voice did not work. Type your question instead'); }
  };
  return btn;
}
function askPanel(p) {
  const out = h('div', { class: 'qas', role: 'log', 'aria-live': 'polite', 'aria-label': 'Answers' });
  const input = h('input', { id: 'askIn', maxlength: '300', placeholder: 'Ask about this match', 'aria-label': 'Question about the match', autocomplete: 'off' });
  async function ask(q, spoken = false) {
    q = (q ?? input.value).trim(); if (!q) return; input.value = '';
    const item = h('div', { class: 'qa' }, h('p', { class: 'q' }, q), h('div', { class: 'skeleton' })); out.append(item);
    while (out.children.length > 8) out.firstChild.remove();
    try { const r = await api(`/matches/${MATCH}/ask`, { method: 'POST', body: { question: q } });
      item.lastChild.replaceWith(h('div', { class: `answer${r.grounded ? '' : ' refused'}` }, r.answer, h('small', {}, r.grounded ? `Answered from the recorded match data${r.source === 'llm' ? ' (AI, checked against the data)' : ''}` : 'The match data cannot answer this')));
      if (spoken && 'speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(r.answer); u.lang = 'en-IN'; speechSynthesis.cancel(); speechSynthesis.speak(u); } }
    catch (e) { item.lastChild.replaceWith(h('div', { class: 'error', role: 'alert' }, e.message)); }
    form.scrollIntoView({ block: 'nearest' });
  }
  const mic = Rec ? micButton(input, (said) => ask(said, true)) : null;
  const form = h('form', { class: 'card ask-form', onsubmit: (e) => { e.preventDefault(); ask(); } }, input, mic, h('button', { class: 'btn primary', type: 'submit' }, 'Ask'));
  p.append(h('div', { class: 'answer' }, 'Ask me anything about this match.'), out,
    h('div', { class: 'chips' }, ['Who is the top scorer?', 'What is the score?', 'What is the required run rate?', 'Who scored the most in the match?', 'What happened in the last over?', 'Who hit the most sixes?'].map((q) => h('button', { type: 'button', onclick: () => ask(q) }, q))),
    form, footNote(`Answers come from the recorded balls. If the data can’t answer, it says so.${Rec ? '' : ' To speak your question, use the microphone on your keyboard.'}`));
}

/* ---------- the four main pages: news, tickets, ask AI, play ---------- */
const pageHead = (t) => { setTitle(t); return h('h1', { class: 'sr-only' }, t); };
function miniScore() {
  return S.m ? liveCard({ id: 'mini', sub: S.route.name === 'news' }) : S.loadErr ? h('div', { id: 'mini' }, waiting('the live match')) : h('div', { id: 'mini', class: 'skeleton', style: 'height:140px;margin-bottom:14px' });
}
const paintMini = () => { const el = $('#mini'); if (el) el.replaceWith(miniScore()); };

const storyHref = (a) => (a.kind === 'live' ? '#/match/summary' : a.kind === 'result' || a.kind === 'feature' ? `#/result/${a.matchNo}/summary` : `#/event/${a.matchNo}`);
function storyCard(a) {
  if (a.kind === 'post') return h('article', { class: 'story' }, h('span', { class: 'story-tag' }, a.tag), h('h2', {}, a.title), h('p', { style: 'white-space:pre-line' }, a.summary), h('div', { class: 'story-foot' }, h('span', {}, dayMonth(a.ts))));
  return h('a', { class: 'story', href: storyHref(a) }, h('span', { class: 'story-tag' }, a.tag), h('h2', {}, a.title), h('p', {}, a.summary),
    h('div', { class: 'story-foot' }, a.teams.map((n) => crest(n, 24)), h('span', {}, a.competition), h('span', { class: 'go' }, a.kind === 'preview' || a.kind === 'record' ? 'Ground and tickets' : 'Scorecard')));
}
async function newsView() {
  const v = $('#view'), tok = S.nav, head = [pageHead('News'), miniScore()];
  v.replaceChildren(...head, skel(), skel());
  let d; try { d = await api('/news'); } catch (e) { if (tok === S.nav) v.replaceChildren(...head, errBox(`Couldn't load the news: ${e.message}`, newsView)); return; }
  if (tok !== S.nav) return;
  v.replaceChildren(head[0], miniScore(), ...d.articles.filter((a) => a.kind !== 'live').map(storyCard), footNote('Stories written from the simulated matches, and by the Krikbuzz team.')); // the live match is the score card on top
}
/* ---------- series (each league, tournament or tour has its own table, stats and teams), team and player pages ---------- */
const failBox = (what, retry) => (e) => errBox(`Couldn't load ${what}: ${e.message}`, retry);
const teamTile = (t) => h('a', { class: 'team-tile', href: `#/team/${t.slug}` }, h('img', { src: t.logo, alt: '', width: 56, height: 56 }), h('b', {}, t.name), following(t.slug) ? h('span', {}, '★ Following') : null);
const seriesLink = (e) => { if (e.test) return testLink(e); const x = SERIES.find((s) => s.slug === e.slug); return liRow({ left: h('span', { class: 'li-logos' }, x.teams.slice(0, x.hasTable ? 3 : 2).map((t) => logoImg(t.logo, 30))), title: x.name, sub: datesOf(e), right: h('span', { class: `s-state ${seriesState(e)[0]}` }, seriesState(e)[1]), href: `#/series/${x.slug}` }); };
/** One month of series. Its heading opens and closes it, and the browser remembers which ones were closed. */
function monthBox(title, list) {
  const shut = () => JSON.parse(localStorage.getItem('kb_months') || '[]');
  return h('details', { class: 'month', open: !shut().includes(title), ontoggle: (e) => { const rest = shut().filter((x) => x !== title); localStorage.setItem('kb_months', JSON.stringify(e.target.open ? rest : [...rest, title])); } },
    h('summary', {}, h('h2', {}, title), h('span', { class: 'month-n' }, `${list.length} series`), h('span', { class: 'month-go', 'aria-hidden': 'true' })), listCard(list.map(seriesLink)));
}
/** Every series, one year at a time, in date order under its month. This year also starts with what is on now. */
function seriesListView(year) {
  const now = Date.now(), thisYear = yearOf(now), y = year ?? thisYear, months = new Map();
  for (const x of [...calendar(y), ...(off('tests') ? [] : testCalendar(y))].sort((a, b) => a.start - b.start)) { const m = new Date(x.start).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' }); months.set(m, [...(months.get(m) ?? []), x]); }
  $('#view').replaceChildren(pageHead('Series'), segBar('Year', [-1, 0, 1, 2].map((d) => [String(thisYear + d), `#/series/${thisYear + d}`, thisYear + d === y])),
    ...(y === thisYear ? [subHead('Live now'), listCard([...seriesOn(now), ...testsOn(now)].map(seriesLink))] : []),
    ...[...months].flatMap(([m, list]) => monthBox(`${m} ${y}`, list)),
    footNote('Dates are part of the simulation. They are not real fixtures.'));
}
const seriesState = (x) => { const n = Date.now(); return n > x.end ? ['done', 'Finished'] : n >= x.start ? ['on', 'Live now'] : ['soon', 'Upcoming']; };
/** The two sides, matches won between them, how far the tour has got, and who is ahead. */
function seriesScore(d) {
  if (!d.tour) return [];
  const t = d.tour, side = (i) => h('a', { class: 'tour-side', href: `#/team/${d.teams[i].slug}`, 'aria-label': d.teams[i].name }, h('img', { src: d.teams[i].logo, alt: '', width: 72, height: 72 }), h('b', {}, d.teams[i].short));
  return [h('section', { class: 'card tour', 'aria-label': 'Series score' }, h('div', { class: 'tour-top' }, side(0),
    h('div', { class: 'tour-mid' }, h('p', { class: 'tour-n', role: 'img', 'aria-label': `${d.teams[0].name} ${t.won[0]}, ${d.teams[1].name} ${t.won[1]}` }, h('span', {}, t.won[0]), h('i', {}, '-'), h('span', {}, t.won[1])), h('p', { class: 'tour-p' }, `${t.played} / ${t.of} played`)), side(1)),
    h('p', { class: 'tour-line' }, t.line))];
}
const GROUPS = ['Batting', 'Bowling', 'Team'];
const formDots = (form) => h('span', { class: 'form-dots', role: 'img', 'aria-label': `Recent form, newest first: ${form.join(' ') || 'none'}` }, form.map((f) => h('i', { class: `fm ${f}`, 'aria-hidden': 'true' }, f)));
const LOWER_IS_BETTER = ['economy', 'bowlingStrikeRate', 'bestBowling'];
/** A bar comparing each row with the leader. Only where a bigger number is better, so it cannot mislead. */
const barFor = (c, x) => (LOWER_IS_BETTER.includes(c.key) ? null : h('span', { class: 'sbar', 'aria-hidden': 'true' }, h('span', { style: `width:${Math.max(4, Math.round((parseFloat(x.value) / parseFloat(c.rows[0].value)) * 100))}%` })));
function seriesOverview(d) {
  const last = d.results[0], all = d.boundaries.fours + d.boundaries.sixes;
  return [...seriesScore(d),
    subHead('Leaders', h('a', { class: 'link', href: `#/series/${d.slug}/stats` }, 'All stats')), listCard(['runs', 'wickets', 'sixes', 'strikeRate'].map((k) => leaderRow(d, d.stats.find((c) => c.key === k)))),
    all ? tilesCard([[num(d.boundaries.fours), 'Fours'], [num(d.boundaries.sixes), 'Sixes']], 2) : null,
    ...(d.table?.length ? [subHead('Team form', h('a', { class: 'link', href: `#/series/${d.slug}/table` }, 'Full table')), listCard(d.table.slice(0, 5).map((r, i) => h('a', { class: 'li form-line', href: `#/team/${r.slug}`, 'aria-label': `${r.team}, ${r.points} points` }, h('span', { class: 'rank' }, i + 1), logoImg(r.logo, 32), h('b', { class: 'li-m' }, r.short), formDots(r.form), h('strong', {}, `${r.points} pts`))))] : []),
    ...(last ? [subHead('Latest result'), resultCard(last, { sub: false })] : []),
    subHead('Squads'), h('section', { class: 'card squad-row' }, d.teams.map((t) => h('a', { href: `#/team/${t.slug}`, 'aria-label': t.name }, h('img', { src: t.logo, alt: '', width: 40, height: 40 }), h('span', {}, t.short))))];
}
function seriesStats(d, key) {
  const by = (x) => [x.team, x.note].filter(Boolean).join(' · '), one = d.stats.find((c) => c.key === key);
  if (one) return [subHead(one.title, h('a', { class: 'link', href: `#/series/${d.slug}/stats` }, 'All stats')),
    one.rows.length ? listCard(one.rows.map((x, i) => h('div', { class: 'li' }, h('span', { class: `rank${i < 3 ? ' top' : ''}` }, i + 1), statFace(d, one, x), h('span', { class: 'li-m' }, h('b', {}, one.group === 'Team' ? x.name : plink(x.name)), h('small', {}, by(x)), barFor(one, x)), val(x.value)))) : emptyCard(`Nobody has one yet.${one.rule ? ` ${one.rule}.` : ''}`),
    one.rule && one.rows.length ? footNote(`${one.rule}.`) : null];
  return GROUPS.flatMap((g) => [subHead(g), listCard(d.stats.filter((c) => c.group === g).map((c) => leaderRow(d, c)))]);
}
const nrrText = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(2)}`;
/** A points table with a switch that shows each side's last five results instead of the numbers. `mark`: the sides in this match. */
function pointsCard(name, rows, { title = 'Points table', mark = [] } = {}) {
  const id = `form-${name.replace(/\W+/g, '-')}`, box = h('div'), sw = h('input', { id, type: 'checkbox', role: 'switch', onchange: () => { S.form = sw.checked; draw(); } }); sw.checked = !!S.form;
  const draw = () => box.replaceChildren(h('table', { class: `mt ptable${S.form ? ' forms' : ''}`, 'aria-label': `${name} points table` }, h('thead', {}, h('tr', {}, (S.form ? ['Team', 'Last five, newest first', 'Pts'] : ['Team', 'P', 'W', 'L', 'T', 'NRR', 'Pts']).map((x) => h('th', { scope: 'col' }, x)))),
    h('tbody', {}, rows.map((r, i) => h('tr', { class: mark.includes(r.team) ? 'mine' : null }, h('th', { scope: 'row' }, h('div', { class: 'pt-team' }, h('span', { class: 'rank' }, i + 1), r.logo ? logoImg(r.logo, 28) : null, h('a', { class: 'plink', href: `#/team/${r.slug}`, 'aria-label': r.team }, r.short))),
      S.form ? h('td', {}, r.form.length ? formDots(r.form) : '–') : [r.played, r.won, r.lost, r.tied, nrrText(r.nrr)].map((x) => h('td', {}, x)), h('td', { class: 'strong' }, r.points))))));
  draw(); return h('section', { class: 'card pt-card' }, h('div', { class: 'pt-head' }, h('h2', {}, title), h('label', { class: 'sw-row', for: id }, 'Team form', sw)), box);
}
/** This season's table, then the earlier seasons, each opening to its own table. */
function tablesOf(d, mark) {
  return [pointsCard(`${d.name} ${d.season}`, d.table, { title: `${d.name} ${d.season}`, mark }), subHead('Other seasons'),
    h('section', { class: 'card' }, d.past.map((x) => { const box = h('div'), top = x.table[0]; return h('details', { class: 'season', ontoggle: (e) => { if (e.target.open && !box.firstChild) box.append(pointsCard(`${d.name} ${x.season}`, x.table)); } },
      h('summary', {}, h('span', { class: 'li-m' }, h('b', {}, `${d.name} ${x.season}`), h('small', {}, `Top of the table: ${top.team}`)), logoImg(top.logo, 30), h('span', { class: 'month-go', 'aria-hidden': 'true' })), box); })),
    footNote('2 points for a win, 1 for a tie. Level teams are split by net run rate. Earlier seasons are simulated.')];
}
async function tablePanel(p) {
  const tok = S.nav, no = matchNoNow(), s = seriesOf(no), still = () => tok === S.nav && S.tab === 'table' && $('#panel') === p && matchNoNow() === no;
  p.append(skel()); let d; try { d = await api(`/series/${s.slug}/table`); } catch (e) { if (still()) p.replaceChildren(errBox(`Couldn't load the points table: ${e.message}`, () => { p.replaceChildren(); tablePanel(p); })); return; }
  if (still()) p.replaceChildren(...tablesOf(d, fixtureOf(no).teams.map((t) => t.name)));
}
/** In a series between two sides: the score so far, how they have done against each other, and this series' results. */
async function h2hPanel(p) {
  const tok = S.nav, no = matchNoNow(), slug = seriesOf(no).slug, still = () => tok === S.nav && S.tab === 'h2h' && $('#panel') === p && matchNoNow() === no;
  p.append(skel()); let d, vr; try { [d, vr] = await Promise.all([api(`/series/${slug}?match=${no}`), api(`/matches/${MATCH}/events/${no}/venue`)]); } catch (e) { if (still()) p.replaceChildren(errBox(`Couldn't load head to head: ${e.message}`, () => { p.replaceChildren(); h2hPanel(p); })); return; }
  if (!still()) return; const done = d.around ?? [];
  p.replaceChildren(h('h2', { class: 'h2h-title' }, h('a', { class: 'plink', href: `#/series/${slug}` }, d.name)), ...seriesScore(d), ...h2hCard(vr), subHead('This series'), ...(done.length ? [listCard(done.map((r) => liRow({ left: twoLogos(r.teams.map((t) => teamBy(t.name))), title: r.result, sub: r.teams.map((t) => `${teamBy(t.name).short} ${t.runs}/${t.wickets}`).join(' v '), right: chev(), href: `#/result/${r.matchNo}/summary` })))] : [emptyCard('No finished matches in this series yet.')]));
}
/* ---------- Test cricket ---------- */
const testDates = (m) => `${dayMonth(m.start)} – ${dayMonth(m.end, true)}`, testLine = (m) => (m.state === 'soon' ? `Starts ${dayMonth(m.start, true)}` : m.line);
const testBadge = (m) => (m.state === 'live' ? (/^Day/.test(m.day) ? h('span', { class: 't-live' }, m.day) : h('span', {}, m.day)) : h('span', {}, m.state === 'done' ? 'Result' : 'Upcoming'));
const testRows = (m) => m.teams.map((t) => h('div', { class: `t-row${m.winner && m.winner !== t.name ? ' lost' : ''}` }, h('img', { src: t.logo, alt: '', width: 34, height: 34 }), h('b', {}, t.name), h('span', {}, m.state === 'soon' ? '' : t.scores.join(' & ') || 'Yet to bat')));
const testCard = (m, sub = `${m.series} · ${m.title}`) => h('a', { class: 'score-card mlink t-card', href: `#/test/${m.id}`, 'aria-label': `${sub}, ${m.teams.map((t) => `${t.name} ${t.scores.join(' and ')}`).join(', ')}, ${testLine(m)}. Open scorecard` },
  h('div', { class: 'sc-sub' }, h('span', {}, sub), h('span', { class: 't-state' }, testBadge(m))), testRows(m), h('div', { class: 'sc-line' }, testLine(m)));
const testLink = (e) => { const t = [e.home, e.away].map((x) => TEAMS.find((y) => y.slug === x)); return liRow({ left: h('span', { class: 'li-logos' }, t.map((x) => logoImg(x.logo, 30))), title: e.name, sub: datesOf(e), right: h('span', { class: `s-state ${seriesState(e)[0]}` }, seriesState(e)[1]), href: `#/tests/${e.slug}/${e.year}` }); };
const testsOn = (now) => off('tests') ? [] : [yearOf(now) - 1, yearOf(now)].flatMap(testCalendar).filter((x) => x.start <= now && now <= x.end);
/** Loads the Tests for the matches page, at most once a minute. */
async function loadTests() {
  if (off('tests')) return; if (S.tests && Date.now() - S.testsAt < 60000) return; S.testsAt = Date.now();
  try { S.tests = (await api('/tests')).series; if (S.route.name === 'home') renderHomeBody(); } catch { S.testsAt = 0; }
}
/** The Tests to show on the matches page: those in play, then the latest result and the next one. */
function homeTests(f) {
  if (off('tests')) return [];
  const all = (S.tests ?? []).flatMap((s) => s.matches), on = all.filter((m) => m.state === 'live'), done = all.filter((m) => m.state === 'done').sort((a, b) => b.end - a.end), soon = all.filter((m) => m.state === 'soon').sort((a, b) => a.start - b.start);
  const list = f === 'live' ? on : f === 'results' ? done.slice(0, 5) : f === 'upcoming' ? soon.slice(0, 3) : [...on, ...soon.slice(0, 1), ...done.slice(0, 1)];
  return list.length ? [subHead('Test matches', f === 'all' ? h('a', { class: 'link', href: `#/tests/${TEST_SERIES[0].slug}/${S.tests.find((s) => s.slug === TEST_SERIES[0].slug).year}` }, 'The Ashes') : null), ...list.map((m) => testCard(m))] : [];
}
async function testSeriesView(slug, year) {
  const v = $('#view'), tok = S.nav, s = TEST_SERIES.find((x) => x.slug === slug), head = pageHead(s?.name ?? 'Test series'); v.replaceChildren(head, skel());
  let d; try { d = await api(`/tests/${slug}/${year}`); } catch (e) { if (tok === S.nav) v.replaceChildren(head, e.status === 404 ? emptyCard('That Test series does not exist. ', h('a', { class: 'link', href: '#/series' }, 'See all series')) : failBox('the series', () => testSeriesView(slug, year))(e)); return; }
  if (tok !== S.nav) return; const groups = [['Live', 'live'], ['Upcoming', 'soon'], ['Results', 'done']];
  v.replaceChildren(head, ...seriesScore(d), h('p', { class: 's-when' }, h('span', { class: `s-state ${seriesState(d)[0]}` }, seriesState(d)[1]), datesOf(d)),
    ...groups.flatMap(([t, k]) => { const l = d.matches.filter((m) => m.state === k); if (k === 'done') l.reverse(); return l.length ? [subHead(t), ...l.map((m) => testCard(m, `${m.title} · ${m.venue.city}`))] : []; }),
    footNote('Five days, 90 overs a day. Every Test here is simulated.'));
}
let testTimer;
async function testView(id, quiet = false) {
  const v = $('#view'), tok = S.nav; clearTimeout(testTimer); if (!quiet) { S.testInn = null; v.replaceChildren(pageHead('Test match'), skel()); }
  const again = () => { testTimer = setTimeout(() => { if (tok === S.nav) (document.hidden ? again() : testView(id, true)); }, 30000); };
  let m; try { m = await api(`/tests/${id}`); } catch (e) { if (tok !== S.nav) return; if (quiet) return again(); v.replaceChildren(pageHead('Test match'), e.status === 404 ? emptyCard('That Test does not exist. ', h('a', { class: 'link', href: '#/series' }, 'See all series')) : failBox('this Test', () => testView(id))(e)); return; }
  if (tok !== S.nav) return; if (m.state !== 'done') again();
  const draw = () => {
    const n = Math.min(S.testInn ?? m.innings.length - 1, m.innings.length - 1), c = m.innings[n], body = h('div'), short = (name) => m.teams.find((t) => t.name === name).short, nthOf = (i) => m.innings.slice(0, i + 1).filter((x) => x.battingTeam === m.innings[i].battingTeam).length;
    if (c) scorecardCards(body, { ...c, sides: { bat: teamBy(c.battingTeam), bowl: teamBy(c.bowlingTeam) } }, m.state === 'live' && n === m.innings.length - 1);
    const info = [['Series', h('a', { class: 'plink', href: `#/tests/${m.slug}/${m.year}` }, m.series)], ['Match', `${m.title} of ${m.of}`], ['Dates', testDates(m)], ['Ground', `${m.venue.name}, ${m.venue.city}`], ...(m.toss ? [['Toss', m.toss]] : [])];
    v.replaceChildren(pageHead(m.teams.map((t) => t.short).join(' v ')), h('section', { class: 'score-card t-card' }, h('div', { class: 'sc-sub' }, h('span', {}, `${m.series} · ${m.title}`), h('span', { class: 't-state' }, testBadge(m))), testRows(m), h('div', { class: 'sc-line' }, testLine(m))),
      c ? h('div', { class: 'innsw', role: 'group', 'aria-label': 'Innings' }, m.innings.map((x, i) => h('button', { class: 'inns-b', type: 'button', 'aria-pressed': i === n, 'aria-label': `${x.battingTeam}, innings ${nthOf(i)}`, onclick: () => { S.testInn = i; draw(); document.querySelectorAll('.inns-b')[i]?.focus({ preventScroll: true }); } }, `${short(x.battingTeam)} ${nthOf(i) === 1 ? '1st' : '2nd'}`))) : null, body,
      subHead('Match details'), kvRows(info), footNote('This Test is simulated: 90 overs a day for five days.'));
  };
  draw();
}
/* ---------- the real match: a past game played back at the fan's own pace. Everything after the first load happens in the browser ---------- */
const REAL_SPEEDS = [['1×', 2500], ['4×', 625], ['10×', 250]], REAL_TABS = [['live', 'Match'], ['card', 'Scorecard'], ['comm', 'Commentary'], ['graphs', 'Graphs']];
let realData = null, realTimer = 0; const realAt = { seq: 0, speed: 0, tab: 'live', inn: null };
async function realView() {
  const v = $('#view'), tok = S.nav; clearTimeout(realTimer); v.replaceChildren(pageHead('Real match'), skel());
  try { realData ??= await api('/real-match'); } catch (e) { if (tok === S.nav) v.replaceChildren(pageHead('Real match'), failBox('the real match', realView)(e)); return; }
  if (tok !== S.nav) return;
  const m = realData, end = m.balls.length, head = h('section', { class: 'score-card t-card' }), body = h('div', { id: 'realBody' }), said = h('p', { class: 'sr-only', role: 'status' }), at = h('span', {}), of = h('span', {}); let on = false, graphs = null;
  if (realAt.seq >= end) realAt.seq = 0;
  const bar = h('input', { type: 'range', class: 'recap-bar', min: 0, max: end, step: 1, value: 0, 'aria-label': 'Ball of the match', oninput: () => move(Number(bar.value)) });
  const play = h('button', { type: 'button', class: 'btn primary recap-play', onclick: () => { if (!on && realAt.seq >= end) move(0); run(!on); } });
  const overEnd = () => (m.balls.find((b, i) => b.seq > realAt.seq && (m.balls[i + 1]?.over !== b.over || m.balls[i + 1].innings !== b.innings))?.seq ?? end), wicket = () => m.balls.find((b) => b.seq > realAt.seq && b.wicket)?.seq ?? end;
  const over = h('button', { type: 'button', class: 'btn', onclick: () => move(overEnd()) }, 'Next over'), wkt = h('button', { type: 'button', class: 'btn', onclick: () => move(wicket()) }, 'Next wicket');
  const speeds = h('div', { class: 'real-speed', role: 'group', 'aria-label': 'Speed' }, REAL_SPEEDS.map(([t], i) => h('button', { type: 'button', class: 'inns-b', onclick: () => { realAt.speed = i; if (on) run(true); paint(); } }, t)));
  const tabs = h('div', { class: 'segbar', role: 'group', 'aria-label': 'Parts of the match' }, REAL_TABS.map(([k, t]) => h('button', { type: 'button', 'data-k': k, onclick: () => { realAt.tab = k; paint(); } }, t)));
  const inns = h('div', { class: 'innsw', role: 'group', 'aria-label': 'Innings' }, m.teams.map((t, i) => h('button', { type: 'button', class: 'inns-b', onclick: () => { realAt.inn = i + 1; paint(); } }, t.name)));
  const run = (yes) => { clearTimeout(realTimer); on = yes && realAt.seq < end; paintPlay(); if (on) realTimer = setTimeout(step, REAL_SPEEDS[realAt.speed][1]); };
  const step = () => { if (tok !== S.nav) return; if (!document.hidden) move(realAt.seq + 1); if (on) run(true); };
  const move = (seq) => {
    const was = realAt.seq; realAt.seq = Math.max(0, Math.min(end, seq)); if (realState(m, was).innings !== realState(m, realAt.seq).innings) realAt.inn = null; if (realAt.seq >= end) run(false);
    const b = m.balls[realAt.seq - 1]; if (b && (b.wicket || realAt.seq === end || realAt.seq !== was + 1)) said.textContent = `${b.score.runs} for ${b.score.wickets}. ${b.commentary}`; paint();
  };
  const paintPlay = () => play.replaceChildren(...(on ? [icon('pause'), 'Pause'] : realAt.seq >= end ? [icon('replay'), 'Play again'] : [icon('play'), 'Play']));
  function paint() {
    const st = realState(m, realAt.seq), b = m.balls[realAt.seq - 1], pct = (realAt.seq / end) * 100, press = (box, i) => [...box.children].forEach((x, k) => x.setAttribute('aria-pressed', String(k === i)));
    head.replaceChildren(h('div', { class: 'sc-sub' }, h('span', {}, m.title)), h('div', { class: 'sc-row' }, ...realSides((_, i) => (i && st.innings === 1 ? [null, 'Yet to bat'] : [`${st.scores[i].runs}/${st.scores[i].wickets}`, `${st.scores[i].overs} ov`])).map((x) => teamBox(...x)), badgeEl('real')), h('div', { class: 'sc-line' }, st.line));
    bar.value = realAt.seq; bar.style.setProperty('--p', `${pct}%`); bar.setAttribute('aria-valuetext', b ? `${b.battingTeam}, ${st.scores[st.innings - 1].overs} overs` : 'Start of the match');
    at.textContent = b ? `${m.teams[st.innings - 1].short} ${st.scores[st.innings - 1].overs} ov` : 'Start'; of.textContent = `Ball ${realAt.seq} of ${end}`; over.disabled = wkt.disabled = realAt.seq >= end;
    const n = realAt.inn ?? st.innings; press(speeds, realAt.speed); press(tabs, REAL_TABS.findIndex(([k]) => k === realAt.tab)); press(inns, n - 1); inns.hidden = !['card', 'comm'].includes(realAt.tab); inns.children[1].disabled = st.innings === 1; paintPlay();
    if (realAt.tab === 'graphs') {
      const d = { inns: [upTo(m, realAt.seq, 1), ...(st.innings === 2 ? [upTo(m, realAt.seq, 2)] : [])], sides: m.teams, limit: m.oversLimit, live: !st.over };
      if (graphs && body.firstChild === graphs.root) graphs.update(d); else { graphs = createGraphs(h, d); body.replaceChildren(graphs.root); } return;
    }
    const p = h('div'); if (realAt.tab === 'card') scorecardCards(p, realCard(m, realAt.seq, n), !st.over && n === st.innings); else if (realAt.tab === 'comm') commentaryList(p, upTo(m, realAt.seq, n)); else realLive(p, m, st, b);
    body.replaceChildren(p);
  }
  v.replaceChildren(pageHead('Real match'), head,
    h('section', { class: 'card real-ctl', 'aria-label': 'Playback' }, h('div', { class: 'recap-top' }, play, speeds), bar, h('div', { class: 'recap-time' }, at, of), h('div', { class: 'real-jump' }, over, wkt)), said, tabs, inns, body,
    subHead('Match details'), kvRows([['Match', m.title], ['Date', REAL.date], ['Ground', `${m.venue.name}, ${m.venue.city}`], ['Toss', m.toss], ['Player of the match', m.playerOfMatch]]),
    h('p', { class: 'foot-note' }, 'This match really happened. Ball-by-ball data from ', h('a', { class: 'src', href: m.source.url, target: '_blank', rel: 'noopener noreferrer' }, m.source.name), ', used under the ', h('a', { class: 'src', href: m.source.licenceUrl, target: '_blank', rel: 'noopener noreferrer' }, m.source.licence), '. Krikbuzz wrote the lines from that data.'));
  paint(); run(true);
}
function realLive(p, m, st, b) {
  if (st.over) p.append(card(null, h('div', { class: 'real-end' }, h('b', {}, m.result), h('span', {}, `Player of the match: ${m.playerOfMatch}`))));
  const c = realCard(m, realAt.seq, st.innings), so = upTo(m, realAt.seq, st.innings), names = [...new Set([...so].reverse().map((x) => x.bowler))].slice(0, 2), over = b ? so.filter((x) => x.over === b.over) : [];
  p.append(batTable('Batters at the crease', c.batting.filter((x) => x.atCrease), c.sides, !st.over), bowlTable('Bowlers', names.map((n) => c.bowling.find((x) => x.name === n)), c.sides, (x) => x.name === b?.bowler));
  if (b) p.append(h('section', { class: 'card line-card' }, h('span', {}, `Over ${b.over + 1}`), h('div', { class: `balls${over.length > 6 ? ' tight' : ''}` }, over.map(ballEl))), subHead('Latest balls'), card(null, h('div', {}, [...so].reverse().slice(0, 5).map((x) => commentaryRow(x, true)))));
}
function seriesMatches(d) {
  const next = (S.m ? Array.from({ length: 130 }, (_, i) => liveNo() + i) : []).filter((no) => seriesOf(no).slug === d.slug).slice(0, 3), live = S.m && next[0] === liveNo();
  const soon = live ? next.slice(1) : next;
  return [...seriesScore(d), ...(live ? [subHead('Live'), liveCard({ small: true, sub: false })] : []),
    ...(soon.length ? [subHead('Upcoming'), listCard(soon.map((no) => { const f = fixtureOf(no); return liRow({ left: twoLogos(f.teams), title: `${f.teams[0].name} v ${f.teams[1].name}`, sub: `${f.venue.name}, ${f.venue.city}`, right: chev(), href: `#/event/${no}` }); }))] : []),
    subHead('Results', d.results.length ? `${d.played} played` : null), ...(d.results.length ? d.results.map((r) => resultCard(r, { sub: false })) : [emptyCard('No finished matches in this series yet.')])];
}
async function seriesView(slug, tab, key) {
  const v = $('#view'), tok = S.nav, meta = seriesBySlug(slug);
  if (!meta) return v.replaceChildren(pageHead('Series'), emptyCard('That series does not exist. ', h('a', { class: 'link', href: '#/series' }, 'See all series')));
  const tabs = [['overview', 'Overview'], ['matches', 'Matches'], ...(meta.hasTable ? [['table', 'Table']] : []), ['stats', 'Stats'], ['teams', 'Teams']];
  if (!tabs.some(([k]) => k === tab)) tab = 'overview';
  const y = yearOf(Date.now()), ed = [...calendar(y - 1), ...calendar(y), ...calendar(y + 1)].find((x) => x.slug === slug && x.end >= Date.now()); // the one being played, or the next
  const head = pageHead(meta.name), seg = h('div', {}, segBar(`${meta.name} sections`, tabs.map(([k, t]) => [t, `#/series/${slug}/${k}`, k === tab])), h('p', { class: 's-when' }, h('span', { class: `s-state ${seriesState(ed)[0]}` }, seriesState(ed)[1]), datesOf(ed)));
  v.replaceChildren(head, seg, skel());
  let d, tables; try { [d, tables] = await Promise.all([api(`/series/${slug}`), tab === 'table' ? api(`/series/${slug}/table`) : null]); } catch (e) { if (tok === S.nav) v.replaceChildren(head, seg, failBox('the series', () => seriesView(slug, tab, key))(e)); return; }
  if (tok !== S.nav) return;
  const body = tab === 'table' ? tablesOf(tables) : tab === 'overview' ? seriesOverview(d) : tab === 'stats' ? seriesStats(d, key) : tab === 'teams' ? [h('div', { class: 'team-grid' }, d.teams.map((t) => teamTile(t)))] : seriesMatches(d);
  v.replaceChildren(head, seg, ...body.filter(Boolean));
}
const rolePill = (x) => [x.role, x.captain ? 'Captain' : null, x.keeper && !/keeper/i.test(x.role) ? 'Wicketkeeper' : null].filter(Boolean).join(' · ');
async function teamView(slug) {
  const v = $('#view'), tok = S.nav; v.replaceChildren(pageHead('Team'), skel(), skel());
  let d; try { d = await api(`/teams/${slug}`); } catch (e) { if (tok === S.nav) v.replaceChildren(e.status === 404 ? emptyCard('That team does not exist. ', h('a', { class: 'link', href: '#/series' }, 'See all series')) : failBox('the team', () => teamView(slug))(e)); return; }
  if (tok !== S.nav) return;
  const t = d.team, r = d.record;
  const how = { W: 'Won', L: 'Lost', T: 'Tied' };
  setTitle(t.name);
  v.replaceChildren(h('section', { class: 'card team-head' }, h('img', { src: t.logo, alt: '', width: 68, height: 68 }), h('div', {}, h('h1', {}, t.name), h('p', {}, nowEl(slug))), followBtn(t.name, () => following(slug), () => toggleFollow(t))),
    tilesCard([[String(r.played), 'Played'], [String(r.won), 'Won'], [String(r.lost), 'Lost'], [String(r.tied), 'Tied']], 4),
    ...(d.recent.length ? [subHead('Recent results', formDots(d.form)), listCard(d.recent.map((x) => liRow({ left: crestLi(x.opponent), title: `v ${x.opponent}`, sub: `${how[x.result]}, ${x.line.replace(' v ', ' to ')}`, right: chev(), href: `#/result/${x.matchNo}/summary` })))] : [emptyCard('No matches played yet.')]),
    ...(d.headToHead.length ? [subHead('Head to head', 'Won–lost'), listCard(d.headToHead.map((x) => liRow({ left: crestLi(x.opponent), title: x.opponent, sub: `${x.played} ${x.played === 1 ? 'match' : 'matches'}${x.tied ? `, ${x.tied} tied` : ''}`, right: val(`${x.won}–${x.lost}`) })))] : []),
    subHead('Squad'), squadList(d.squad));
}
/* ---------- rankings, and the teams and players you follow ---------- */
const lastText = (p) => { const l = p.last; if (!l) return 'No matches played yet'; return `Last match: ${[l.bat ? `${l.bat.runs}${l.bat.out ? '' : '*'} off ${plural(l.bat.balls, 'ball')}` : null, l.bowl ? `${l.bowl.wickets}/${l.bowl.runs} with the ball` : null].filter(Boolean).join(', ')}`; };
const rankText = (p) => [['batting', 'batting'], ['bowling', 'bowling'], ['allRounder', 'all-rounders']].filter(([k]) => p.ranks?.[k] && p.ranks[k] <= 20).map(([k, t], i) => `No. ${p.ranks[k]} ${i ? '' : 'in '}${t}`).join(', ');
const RANKS = [['teams', 'Team'], ['batting', 'Batter'], ['bowling', 'Bowler'], ['allRounders', 'All Rounder']], FORMATS = [['odi', 'ODI'], ['t20i', 'T20I'], ['test', 'Test']]; // women play no ranked Tests
const formatsOf = (side) => (side === 'women' ? FORMATS.slice(0, 2) : FORMATS);
const flagEl = (key, women) => { const f = drawn(`flag${women ? ' w' : ''}`, flag(key)); f.setAttribute('aria-hidden', 'true'); return f; };
const moveEl = (n) => (n ? h('span', { class: `mv ${n > 0 ? 'up' : 'dn'}`, role: 'img', 'aria-label': `${n > 0 ? 'Up' : 'Down'} ${plural(Math.abs(n), 'place')}` }, Math.abs(n)) : null);
async function rankingsView(side, format, kind) {
  const v = $('#view'), tok = S.nav, women = side === 'women', to = (g, f, k) => `#/rankings/${g}/${f}/${k}`, isTeam = kind === 'teams';
  const pick = h('select', { 'aria-label': 'Men or women', onchange: (e) => { const g = e.target.value; location.hash = to(g, g === 'women' && format === 'test' ? 'odi' : format, kind); } }, [['men', 'Men'], ['women', 'Women']].map(([k, t]) => h('option', { value: k, selected: k === side }, t)));
  const head = [pageHead('Rankings'), segBar('Ranking', RANKS.map(([k, t]) => [t, to(side, format, k), k === kind])),
    h('div', { class: 'rk-bar' }, h('nav', { class: 'rk-f', 'aria-label': 'Format' }, formatsOf(side).map(([k, t]) => h('a', { href: to(side, k, kind), 'aria-current': k === format ? 'page' : null }, t))), h('span', { class: 'rk-sel' }, pick))];
  v.replaceChildren(...head, skel());
  let d = rankingsView.kept; if (!d || Date.now() - d.at > 30000) { try { d = rankingsView.kept = { ...await api('/rankings'), at: Date.now() }; } catch (e) { if (tok === S.nav) v.replaceChildren(...head, failBox('the rankings', () => rankingsView(side, format, kind))(e)); return; } }
  if (tok !== S.nav) return;
  const th = (t, c) => h('th', { scope: 'col', class: c }, t), name = (x) => (isTeam ? (x.slug ? h('a', { class: 'plink', href: `#/team/${x.slug}` }, x.name) : h('span', { class: 'plink' }, x.name)) : h('a', { class: 'plink', href: `#/player/${encodeURIComponent(x.name)}` }, x.name));
  const row = (x) => h('tr', {}, h('td', { class: 'rk-n' }, x.rank), h('th', { scope: 'row' }, h('div', { class: 'rk-who' }, isTeam ? flagEl(x.flag, women) : h('span', { class: 'rk-face' }, drawn('', portrait(x.name, [teamBy(x.team).crest.c1, teamBy(x.team).crest.c2], women)), flagEl(x.flag, women)),
    h('div', {}, h('span', { class: 'rk-name' }, name(x), isTeam ? null : moveEl(x.move)), isTeam ? null : h('small', {}, x.team)))), isTeam ? [h('td', {}, x.matches), h('td', {}, x.points)] : null, h('td', { class: 'rk-pts' }, x.rating));
  v.replaceChildren(...head, h('section', { class: 'card rk' }, h('table', { class: isTeam ? 'by-team' : null }, h('caption', { class: 'sr-only' }, `${women ? 'Women' : 'Men'}, ${format === 'test' ? 'Test' : format.toUpperCase()}, ${RANKS.find(([k]) => k === kind)[1]}`),
    h('thead', {}, h('tr', {}, th('Rank', 'rk-n'), th(h('span', { class: 'sr-only' }, isTeam ? 'Team' : 'Player')), isTeam ? [th(WORDS ? 'Mat' : 'Matches'), th('Points')] : null, th('Rating'))), h('tbody', {}, d[side][format][kind].map(row)))),
    footNote(`Made-up figures for this demo, not official ICC rankings. ${format === 't20i' ? 'They also move with the T20 matches played in the app.' : 'They change a little every week.'}${d.edited ? ' Some points are set by Krikbuzz.' : ''}`));
}
/** The Players page and the Teams page: search, the ones you follow, trending, and most searched. */
async function peopleView(kind) {
  const v = $('#view'), tok = S.nav, isP = kind === 'player', word = isP ? 'players' : 'teams', all = isP ? TEAMS.flatMap((t) => squadOf(t).map(({ name }) => ({ id: name, name, team: t }))) : TEAMS.map((t) => ({ id: t.slug, name: t.name, team: t }));
  const byId = new Map(all.map((x) => [x.id, x])), is = (id) => (isP ? followingP(id) : following(id)), href = (id) => (isP ? `#/player/${encodeURIComponent(id)}` : `#/team/${id}`);
  let hot = null, mine = [], failed = null;
  const row = (id, sub, onclick) => { const x = byId.get(id); return liRow({ left: logoImg(x.team.logo, 40), title: h('a', { class: 'plink', href: href(id), onclick }, x.name), sub, right: followBtn(x.name, () => is(id), () => (isP ? toggleFollowP(id) : toggleFollow(x.team)), changed) }); };
  const followed = () => {
    const ids = (isP ? S.followP : S.follow).filter((id) => byId.has(id)), info = new Map(mine.map((p) => [p.name, p]));
    return [subHead('Following', plural(ids.length, isP ? 'player' : 'team')), ids.length ? listCard(ids.map((id) => { const p = info.get(id); return row(id, [nowEl(byId.get(id).team.slug), p ? [h('br'), lastText(p), rankText(p) ? [h('br'), rankText(p)] : null] : null]); })) : emptyCard(`You are not following any ${word} yet. Search, or tap Follow below.`)];
  };
  const found = (q) => {
    const hits = all.filter((x) => `${x.name} ${isP ? x.team.name : x.team.short}`.toLowerCase().includes(q)).sort((a, b) => b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q)), count = (id) => () => { api('/popular', { method: 'POST', body: { kind, id } }).catch(() => {}); };
    return [subHead('Search results', `${hits.length} found`), hits.length ? listCard(hits.slice(0, 20).map((x) => row(x.id, isP ? x.team.name : nowEl(x.id), count(x.id)))) : emptyCard(`No ${word} match that. Check the spelling.`), hits.length > 20 ? footNote('Showing the first 20. Type more to narrow it down.') : null];
  };
  const body = h('div'), box = h('input', { type: 'search', placeholder: `Search ${all.length} ${word}`, 'aria-label': `Search ${word}`, maxlength: '40', autocomplete: 'off', oninput: () => draw() });
  const draw = () => {
    const q = box.value.trim().toLowerCase(); if (q) return body.replaceChildren(...found(q).filter(Boolean));
    const lists = failed ? [failBox(`trending ${word}`, get)(failed)] : !hot ? [skel()] : [
      subHead('Trending', 'Last 20 matches'), hot.trending.length ? listCard(hot.trending.map((x) => row(x.id, isP ? `${byId.get(x.id).team.name} · ${x.note}` : x.note))) : emptyCard('Nothing yet. This fills in as matches finish.'),
      subHead('Most searched'), hot.searched.length ? listCard(hot.searched.map((x) => row(x.id, `${isP ? `${byId.get(x.id).team.name} · ` : ''}${x.n === 1 ? '1 search' : `${num(x.n)} searches`}`))) : emptyCard(`No searches yet. The ${word} people look up most show here.`)];
    body.replaceChildren(...followed(), ...lists, isP && off('rankings') ? '' : h('a', { class: 'btn more', href: isP ? '#/rankings' : '#/series' }, isP ? 'See rankings' : 'See all series'));
  };
  const details = async () => { if (isP && S.followP.length) { try { mine = (await api(`/players?names=${encodeURIComponent(S.followP.join(','))}`)).players; } catch { /* names and match times still show */ } } };
  async function changed() { draw(); await details(); if (tok === S.nav && !box.value.trim()) draw(); }
  async function get() { failed = null; try { const [d] = await Promise.all([api('/popular'), details()]); hot = d[word]; } catch (e) { failed = e; } if (tok === S.nav) draw(); }
  v.replaceChildren(pageHead('Following'), segBar('Teams or players', [['Teams', '#/teams', !isP], ['Players', '#/players', isP]]), h('div', { class: 'card find', role: 'search' }, box), body); draw(); get();
}
async function playerView(name) {
  const v = $('#view'), tok = S.nav; v.replaceChildren(pageHead('Player'), skel(), skel());
  let d; try { d = await api(`/players/${encodeURIComponent(name)}`); } catch (e) { if (tok === S.nav) v.replaceChildren(e.status === 404 ? emptyCard('No such player. ', h('a', { class: 'link', href: '#/series' }, 'See all series')) : failBox('the player', () => playerView(name))(e)); return; }
  if (tok !== S.nav) return;
  const b = d.batting, w = d.bowling, ov = `${Math.floor(w.balls / 6)}.${w.balls % 6}`, top = Math.max(1, ...d.recent.map((x) => x.runs));
  v.replaceChildren(h('section', { class: 'card team-head' }, avatar(d.name, 1), h('div', {}, h('h1', {}, d.name), h('p', {}, rolePill(d)), h('a', { class: 'plink tm', href: `#/team/${d.teamSlug}` }, h('img', { src: d.logo, alt: '', width: 20, height: 20 }), d.team)), followBtn(d.name, () => followingP(d.name), () => toggleFollowP(d.name))),
    listCard(liRow({ left: h('span', { class: 'more-ico' }, icon('matches')), title: nowEl(d.teamSlug), sub: lastText(d) }), rankText(d) && !off('rankings') ? liRow({ left: h('span', { class: 'more-ico' }, icon('rank')), title: rankText(d), sub: 'T20I rankings', right: chev(), href: `#/rankings/${TEAMS.find((t) => t.slug === d.teamSlug).women ? 'women' : 'men'}/t20i/${d.ranks.batting <= 20 ? 'batting' : d.ranks.bowling <= 20 ? 'bowling' : 'allRounders'}` }) : null),
    subHead('Batting'), b.innings ? tilesCard([[String(b.runs), 'Runs'], [String(b.innings), 'Innings'], [String(b.best), 'Best score'], [b.strikeRate.toFixed(1), 'Strike rate'], [b.average == null ? '–' : b.average.toFixed(1), 'Average'], [String(b.balls), 'Balls faced'], [String(b.fours), 'Fours'], [String(b.sixes), 'Sixes'], [String(b.outs), 'Times out']]) : emptyCard('Has not batted yet.'),
    ...(d.recent.length ? [subHead('Recent innings'), h('section', { class: 'card' }, d.recent.map((x) => h('div', { class: 'inn-r' }, h('span', {}, `Innings ${x.innings}`), h('span', { class: 'sbar', 'aria-hidden': 'true' }, h('span', { style: `width:${Math.round((x.runs / top) * 100)}%` })), h('b', {}, `${x.runs}${x.out ? '' : '*'} `, h('small', {}, `(${x.balls})`)))))] : []),
    subHead('Bowling'), w.innings ? tilesCard([[String(w.wickets), 'Wickets'], [ov, 'Overs'], [w.economy.toFixed(2), 'Economy'], [w.best ?? '–', 'Best']], 4) : emptyCard('Has not bowled yet.'),
    footNote('All figures come from the simulated matches played so far.'));
}
function ticketRow(no) {
  const f = fixtureOf(no), [a, b] = f.teams;
  return h('div', { class: 'tk-card' }, h('div', { class: 'tk-top' }, twoLogos(f.teams), h('div', {}, h('b', {}, `${a.name} v ${b.name}`), h('small', {}, placeOf(no)))),
    h('div', { class: 'tk-end' }, etaEl(no), h('span', { class: 'tk-from' }, 'from ', h('b', {}, money(12))), h('a', { class: 'btn primary', href: `#/event/${no}/tickets`, 'aria-label': `Book ${a.name} v ${b.name}` }, 'Book')));
}
async function ticketsView() {
  const v = $('#view'), tok = S.nav, head = pageHead('Tickets');
  if (!S.m) return v.replaceChildren(head, waiting());
  const mine = h('div', {}, S.user ? h('div', { class: 'skeleton', style: 'height:92px' }) : h('section', { class: 'card prompt-card' }, h('p', {}, 'Sign in to book seats and see your tickets here.'), h('button', { class: 'btn primary', onclick: () => openAuth('login') }, 'Sign in')));
  v.replaceChildren(head, mine, ...(off('tickets') ? [footNote('Booking is switched off right now.')] : [subHead('Upcoming matches'), listCard([1, 2, 3, 4, 5, 6].map((k) => ticketRow(liveNo() + k))), footNote('Demo bookings only. No payment is taken.')]));
  if (!S.user) return;
  if (!S.tickets) { try { S.tickets = (await api('/me/tickets')).tickets; } catch { S.tickets = []; } }
  if (tok !== S.nav) return;
  mine.replaceChildren(...(S.tickets.length ? S.tickets.map(ticketStub) : [emptyCard('No tickets yet. Pick a match below.')]));
}
function askView() {
  const v = $('#view'), box = h('div');
  v.replaceChildren(pageHead('Ask AI'), miniScore(), box); askPanel(box);
}
function playView() {
  const v = $('#view'), box = h('div');
  v.replaceChildren(pageHead('Play'), miniScore(), box);
  if (!S.m) return S.loadErr ? null : box.append(waiting());
  predictPanel(box); boardPanel(box);
  if (S.board === null) loadBoard(); if (S.user && !S.preds.length) loadPreds();
}

/* ---------- account ---------- */
/* Tickets and Ask AI are not in the bottom bar, so Account links to them. */
const menuRow = (ico, title, sub, on) => { const kids = [h('span', { class: 'more-ico' }, icon(ico)), h('span', { class: 'li-m' }, h('b', {}, title), sub ? h('small', {}, sub) : null), chev()]; return typeof on === 'string' ? h('a', { class: 'li', href: on }, kids) : h('button', { class: 'li', type: 'button', onclick: on }, kids); };
const APP_VERSION = '1.1.0';
const LANGUAGES = [['en', 'English'], ['hi', 'हिन्दी'], ['te', 'తెలుగు'], ['ta', 'தமிழ்'], ['kn', 'ಕನ್ನಡ']], THEMES = [['light', 'Light', 'The usual Krikbuzz look'], ['dark', 'Dark', 'Easier on the eyes at night'], ['auto', 'Same as my phone', 'Follows the light or dark setting of this device']];
/** The top of the menu: what there is to open. */
function moreCard() {
  const row = menuRow;
  return listCard(
    off('rankings') ? null : row('rank', 'Rankings', null, '#/rankings'),
    row('cal', 'Fixtures', null, '#/fixtures'),
    row('trophy', 'All Series', null, '#/series'),
    row('people', 'Following', null, '#/teams'),
    off('tickets') && !S.user ? null : row('ticket', 'Tickets', null, '#/tickets'),
    off('ask') ? null : row('ai', 'Ask AI', null, '#/ask'));
}
/** The lower half: settings and help. */
function appSettings() {
  const row = menuRow;
  return h('div', { class: 'app-set' }, subHead('App settings'), listCard(
    row('gear', 'Match Settings', null, '#/settings/match'),
    row('contrast', 'App Theme', null, '#/settings/theme'),
    row('bell', 'Notification Settings', null, '#/settings/alerts'),
    row('lang', 'Languages', null, '#/settings/language'),
    row('report', 'Report a Problem', null, '#/report'),
    row('shield', 'Terms & Privacy Policy', null, '#/terms'),
    S.user ? row('logout', 'Logout', null, signOut) : null), h('p', { class: 'app-v' }, `v ${APP_VERSION}`));
}
function safetyCard() {
  return h('div', {}, subHead('Account safety'), listCard(menuRow('lock', 'Change password', null, '#/password'), menuRow('logout', 'Sign out other devices', 'Keeps you signed in here only', signOutOthers), S.user.role === 'admin' ? null : menuRow('trash', 'Delete my account', null, '#/delete')));
}
/** The next matches, and the Tests coming up. */
function fixturesView() {
  const v = $('#view'), only = { mine: false }, box = h('div'), draw = () => {
    if (!S.m) return box.replaceChildren(waiting('the next matches'));
    const nos = Array.from({ length: 20 }, (_, i) => liveNo() + 1 + i).filter((n) => !only.mine || followsMatch(n));
    box.replaceChildren(...(nos.length ? nos.map(upcomingCard) : [emptyCard('None of the next 20 matches has a team you follow. ', h('a', { class: 'link', href: '#/teams' }, 'Follow a team'))]));
  };
  const tabs = [['All matches', false], ['My teams', true]].map(([t, mine]) => h('button', { type: 'button', 'aria-pressed': !mine, onclick: (e) => { only.mine = mine; tabs.forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); draw(); } }, t)), which = h('div', { class: 'segbar', role: 'group', 'aria-label': 'Which matches' }, tabs);
  v.replaceChildren(pageHead('Fixtures'), which, box, h('a', { class: 'btn more', href: '#/series' }, 'See all series')); draw();
}
/** Tell the person who runs the app that something is wrong. */
function reportView() {
  const v = $('#view'), text = h('textarea', { id: 'rpText', maxlength: '600', rows: '6', placeholder: 'What went wrong, and on which page?' }), say = h('p', { class: 'error', role: 'alert', hidden: true }), go = h('button', { class: 'btn primary block', type: 'submit' }, 'Send report');
  const send = async (e) => {
    e.preventDefault(); say.hidden = true; if (text.value.trim().length < 5) { say.textContent = tr('Write a few words about the problem first'); say.hidden = false; return text.focus(); }
    go.disabled = true; try { await api('/problems', { method: 'POST', body: { text: text.value, page: S.cameFrom } }); v.replaceChildren(pageHead('Report a Problem'), h('section', { class: 'card welcome-c rp-done' }, h('h1', { tabindex: '-1' }, 'Thank you'), h('p', {}, 'Your report was sent. The person who runs Krikbuzz will read it.'), h('a', { class: 'btn block', href: '#/account' }, 'Back to Account'))); $('.rp-done h1').focus(); }
    catch (x) { say.textContent = x.message; say.hidden = false; go.disabled = false; }
  };
  v.replaceChildren(pageHead('Report a Problem'), h('div', { class: 'signin' }, h('section', { class: 'card signin-card' }, h('form', { class: 'signin-form', novalidate: true, onsubmit: send }, h('label', { for: 'rpText' }, 'What is the problem?'), text, h('p', { class: 'p-lead' }, 'Please don’t write passwords or phone numbers here.'), say, go))));
}
async function signOutOthers() {
  try { const r = await api('/me/signout-others', { method: 'POST' }); S.token = r.token; localStorage.setItem('kb_token', r.token); toast('Every other device is signed out'); } catch (e) { toast(e.message); }
}
/* ---------- profile photo: picked up to 20 MB, shrunk here, seen only by its owner ---------- */
const PHOTO_MAX = 20 * 1024 * 1024;
const face = (cls, name) => h('span', { class: cls, 'aria-hidden': 'true' }, S.photo ? h('img', { src: S.photo, alt: '' }) : initial(name));
const showPhoto = () => { paintAuth(); if (['account', 'profile'].includes(S.route.name)) { document.querySelectorAll('.acc-av').forEach((e) => e.replaceWith(face('acc-av', S.user.name))); const r = $('.photo-row'); if (r) r.replaceWith(photoRow()); } };
async function loadPhoto() {
  const t = S.token; if (!t) return;
  try {
    const r = await fetch('/api/me/photo', { headers: { authorization: `Bearer ${t}` } }); if (r.status !== 200) return;
    const url = await toUrl(await r.blob()); if (S.token === t) { S.photo = url; showPhoto(); }
  } catch { /* the first letter of the name stands in */ }
}
const toUrl = (blob) => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(blob); });
/** A centred square, 512 px at most. Drawing it again also drops the location and other details a camera saves in the file. */
async function shrink(file) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }), s = Math.min(img.width, img.height), out = Math.min(512, s), c = h('canvas', { width: out, height: out }), g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, out, out); g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, out, out); img.close();
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('empty'))), 'image/jpeg', 0.86));
}
function pickPhoto() {
  const input = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' });
  input.onchange = () => { if (input.files[0]) savePhoto(input.files[0]); }; input.click();
  async function savePhoto(file) {
    if (file.size > PHOTO_MAX) return toast('That photo is over 20 MB. Choose a smaller one');
    let small; try { small = await shrink(file); } catch { return toast('That file could not be read. Use a JPG, PNG or WebP'); }
    const t = S.token;
    try {
      const r = await fetch('/api/me/photo', { method: 'PUT', headers: { authorization: `Bearer ${t}`, 'content-type': 'image/jpeg' }, body: small });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error?.message || 'Try again');
      const url = await toUrl(small); if (S.token !== t) return; S.photo = url; showPhoto(); toast('Photo saved');
    } catch (e) { toast(`Photo not saved. ${e.message}`); }
  }
}
async function removePhoto() { try { await api('/me/photo', { method: 'DELETE' }); S.photo = null; showPhoto(); toast('Photo removed'); } catch (e) { toast(e.message); } }
const photoRow = () => h('div', { class: 'photo-row' }, face('acc-av', S.user.name), h('div', {}, h('div', { class: 'photo-acts' }, h('button', { class: 'btn', type: 'button', onclick: pickPhoto }, S.photo ? 'Change photo' : 'Add photo'), S.photo ? h('button', { class: 'btn quiet', type: 'button', onclick: removePhoto }, 'Remove') : null), h('small', {}, 'JPG, PNG or WebP, up to 20 MB. Only you can see it.')));

/** The user ID box, with a line under it that says whether it is still free while the person types. */
function idBox(id, onType = () => {}) {
  const rule = 'Letters, numbers and underscore, 3 to 20. You can’t change it later.', say = h('small', { class: 'id-say', id: `${id}Say`, role: 'status' }, rule); let timer = 0, turn = 0;
  const show = (t, how) => { say.textContent = t; say.className = `id-say ${how}`; input.setAttribute('aria-invalid', how === 'no'); };
  const input = h('input', { id, maxlength: '20', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', 'aria-describedby': `${id}Say`, oninput: () => {
    clearTimeout(timer); onType(); const v = input.value.trim(), mine = ++turn;
    if (/[^A-Za-z0-9_]/.test(v)) return show('Only letters, numbers and underscore can be used', 'no'); if (v.length < 3) return show(rule, '');
    show('Checking…', ''); timer = setTimeout(async () => { try { const r = await api(`/auth/user-id/${v}`); if (mine === turn) show(r.available ? `${v} is free` : r.message, r.available ? 'yes' : 'no'); } catch { if (mine === turn) show(rule, ''); } }, 350);
  } });
  return { input, say };
}
/** The menu: who you are on top, then where to go, then the settings. */
function accountView() {
  const v = $('#view'); setTitle('Account');
  const u = S.acct?.user ?? S.user, sub = !u ? 'Predict overs, chat and earn points' : u.email ? maskEmail(u.email) : u.phone ? maskPhone(u.phone) : u.role === 'admin' ? 'Admin' : 'See your details';
  const top = [u ? face('acc-av', u.name) : h('span', { class: 'acc-av', 'aria-hidden': 'true' }, icon('user')), h('span', { class: 'li-m' }, h('b', { class: 'acc-name' }, u ? document.createTextNode(u.name) : 'Sign in'), h('small', { class: 'acc-mail' }, sub)), chev()];
  v.replaceChildren(h('div', { class: 'acc' }, h('h1', { class: 'sr-only' }, 'Account'), h('section', { class: 'card' }, u ? h('a', { class: 'li me-row', href: '#/profile' }, top) : h('button', { class: 'li me-row', type: 'button', onclick: () => openAuth() }, top)), moreCard(), appSettings()));
  if (S.user && !S.acct) { const tok = S.nav; api('/me').then((d) => { S.acct = d; if (tok === S.nav) accountView(); }, (e) => { if (e.status === 401) signOut(); }); }
}
/** Your own details: name, contact, photo, points, password. */
async function profileView() {
  const v = $('#view'), tok = S.nav; if (!S.user) return openAuth();
  setTitle('Your details');
  let shown = false; // email and phone stay hidden until their owner taps Show
  const draw = () => {
    const u = S.acct?.user ?? S.user, st = S.acct?.stats;
    const rows = kvRows([['Name', u.name], ['User ID', u.username ?? '…'], ['Email', u.email ? (shown ? u.email : maskEmail(u.email)) : S.acct ? 'Not added' : '…'], ['Phone number', u.phone ? (shown ? u.phone : maskPhone(u.phone)) : S.acct ? 'Not added' : '…'], ['Member since', u.createdAt ? since(u.createdAt) : '—']]);
    const peek = u.email || u.phone ? h('button', { class: 'peek', type: 'button', 'aria-pressed': shown, onclick: () => { shown = !shown; draw(); $('.peek')?.focus({ preventScroll: true }); } }, icon(shown ? 'eye-off' : 'eye'), shown ? 'Hide' : 'Show') : null;
    const form = () => {
      const name = h('input', { id: 'eName', value: u.name, maxlength: '50', autocomplete: 'name' }), phone = h('input', { id: 'ePhone', value: u.phone || '', type: 'tel', inputmode: 'tel', maxlength: '20', autocomplete: 'tel', placeholder: '+91 98765 43210' });
      const err = h('p', { class: 'error', role: 'alert', hidden: true }), uid = u.usernameChosen === false && u.role !== 'admin' ? idBox('eUser', () => { err.hidden = true; }) : null;
      return h('form', { class: 'acc-form', onsubmit: async (e) => {
        e.preventDefault(); err.hidden = true;
        try { const r = await api('/me', { method: 'PATCH', body: { name: name.value, phone: phone.value, ...(uid?.input.value.trim() ? { username: uid.input.value } : {}) } }); S.acct = r; S.user = slimUser(r.user); localStorage.setItem('kb_user', JSON.stringify(S.user)); S.editing = false; paintAuth(); toast('Profile updated'); draw(); }
        catch (x) { err.textContent = x.message; err.hidden = false; }
      } }, photoRow(), h('label', {}, 'Name', name), uid ? h('label', { for: 'eUser' }, 'User ID', uid.input) : null, uid?.say ?? null, h('label', {}, 'Mobile number (optional)', phone), err,
        h('div', { class: 'dlg-actions' }, h('button', { class: 'btn primary', type: 'submit' }, 'Save'), h('button', { class: 'btn quiet', type: 'button', onclick: () => { S.editing = false; draw(); } }, 'Cancel')));
    };
    if (tok !== S.nav) return;
    v.replaceChildren(h('div', { class: 'acc' },
      h('section', { class: 'card acc-head' }, h('button', { class: 'av-btn', type: 'button', 'aria-label': S.photo ? 'Change your photo' : 'Add your photo', onclick: pickPhoto }, face('acc-av', u.name), h('span', { class: 'av-cam' }, icon('camera'))), h('div', { class: 'li-m' }, h('h1', { class: 'acc-name' }, document.createTextNode(u.name)), h('div', { class: 'acc-mail' }, u.email ? maskEmail(u.email) : u.phone ? maskPhone(u.phone) : ''), u.role === 'admin' ? h('span', { class: 'pillrole' }, 'Admin') : null),
        S.editing ? null : h('button', { class: 'btn', type: 'button', 'aria-label': 'Edit your details', onclick: () => { S.editing = true; draw(); $('#eName')?.focus(); } }, 'Edit')),
      tilesCard([['Predictions', st?.predictions], ['Points', st?.points], ['Exact', st?.exact]].map(([k, n]) => [n == null ? '–' : num(n), k])),
      u.usernameChosen === false && u.role !== 'admin' && !S.editing ? h('section', { class: 'card id-ask' }, h('div', {}, h('b', {}, 'Choose your user ID'), h('p', {}, `Yours is ${u.username} for now. Pick one that nobody else has.`)), h('button', { class: 'btn primary', type: 'button', onclick: () => { S.editing = true; draw(); $('#eUser')?.focus(); } }, 'Choose')) : null,
      subHead('Your details', S.editing ? null : peek), S.editing ? h('section', { class: 'card' }, form()) : rows,
      safetyCard(),
      h('div', { class: 'acc-end' }, h('button', { class: 'btn out', type: 'button', onclick: signOut }, icon('logout'), 'Sign out'))));
  };
  draw();
  try { S.acct = await api('/me'); if (tok === S.nav && !S.editing) draw(); } catch (e) { if (e.status === 401) signOut(); }
}

const replayWelcome = () => { localStorage.removeItem('kb_welcome'); sessionStorage.removeItem('kb_boot'); location.reload(); };

/* ---------- change password, terms, privacy ---------- */
/** A password box with an eye button. hide() puts the dots back before the value is sent. */
function passBox(id, autocomplete) {
  const input = h('input', { id, type: 'password', autocomplete, maxlength: '128' });
  const set = (shown) => { input.type = shown ? 'text' : 'password'; eye.setAttribute('aria-label', shown ? 'Hide password' : 'Show password'); eye.replaceChildren(icon(shown ? 'eye-off' : 'eye')); };
  const eye = h('button', { class: 'eye', type: 'button', 'aria-label': 'Show password', onclick: () => set(input.type === 'password') }, icon('eye'));
  return { input, box: h('div', { class: 'pass-box' }, input, eye), hide: () => set(false) };
}
async function passwordView() {
  const v = $('#view'), tok = S.nav, head = pageHead('Change password'), wrap = (...kids) => v.replaceChildren(head, h('div', { class: 'signin' }, h('section', { class: 'card signin-card' }, kids)));
  if (!S.user) return openAuth();
  if (!S.acct) { v.replaceChildren(head, skel()); try { S.acct = await api('/me'); } catch (e) { if (e.status === 401) return signOut(); if (tok === S.nav) v.replaceChildren(head, errBox('Couldn’t load your account.', passwordView)); return; } }
  if (tok !== S.nav) return;
  if (!S.acct.hasPassword) return wrap(h('p', { class: 'p-lead' }, S.user.role === 'admin' ? 'The admin password is set in the server settings, so it can’t be changed here.' : 'You sign in with a code or with Google, so this account has no password to change.'), h('a', { class: 'btn block', href: '#/account' }, 'Back to Account'));
  const cur = passBox('cPass', 'current-password'), nxt = passBox('nPass', 'new-password'), say = h('p', { class: 'error', role: 'alert', hidden: true }), go = h('button', { class: 'btn primary block', type: 'submit' }, 'Change password');
  wrap(h('p', { class: 'p-lead' }, 'Use at least 8 characters. Every other device signed in to your account will be signed out.'),
    h('form', { class: 'signin-form', novalidate: true, onsubmit: async (e) => {
      e.preventDefault(); say.hidden = true; go.disabled = true; cur.hide(); nxt.hide();
      try { const r = await api('/me/password', { method: 'POST', body: { current: cur.input.value, next: nxt.input.value } }); S.token = r.token; localStorage.setItem('kb_token', r.token); toast('Password changed'); if (tok === S.nav) location.hash = '#/account'; }
      catch (x) { say.textContent = x.message; say.hidden = false; go.disabled = false; }
    } }, h('label', { for: 'cPass' }, 'Current password'), cur.box, h('label', { for: 'nPass' }, 'New password'), nxt.box, say, go));
}
async function deleteView() {
  const v = $('#view'), tok = S.nav, head = pageHead('Delete my account'), wrap = (...kids) => v.replaceChildren(head, h('div', { class: 'signin' }, h('section', { class: 'card signin-card' }, kids)));
  if (!S.user) return openAuth();
  if (!S.acct) { v.replaceChildren(head, skel()); try { S.acct = await api('/me'); } catch (e) { if (e.status === 401) return signOut(); if (tok === S.nav) v.replaceChildren(head, errBox('Couldn’t load your account.', deleteView)); return; } }
  if (tok !== S.nav) return;
  if (S.user.role === 'admin') return wrap(h('p', { class: 'p-lead' }, 'The admin account can’t be deleted.'), h('a', { class: 'btn block', href: '#/account' }, 'Back to Account'));
  const secret = S.acct.hasPassword, pass = secret ? passBox('dPass', 'current-password') : null, word = secret ? pass.input : h('input', { id: 'dWord', autocomplete: 'off', autocapitalize: 'characters', maxlength: '10' });
  const say = h('p', { class: 'error', role: 'alert', hidden: true }), go = h('button', { class: 'btn danger block', type: 'submit' }, 'Delete my account');
  wrap(h('p', { class: 'p-lead' }, 'This removes your name, email, phone number, photo, predictions, points, chat messages and tickets. Nobody else can use your user ID afterwards. It can’t be undone.'),
    h('form', { class: 'signin-form', novalidate: true, onsubmit: async (e) => {
      e.preventDefault(); say.hidden = true; go.disabled = true; pass?.hide();
      try { await api('/me', { method: 'DELETE', body: secret ? { password: word.value } : { confirm: word.value.trim().toUpperCase() } }); location.hash = '#/account'; signOut(); toast('Your account is deleted'); }
      catch (x) { say.textContent = x.message; say.hidden = false; go.disabled = false; word.focus(); }
    } }, h('label', { for: word.id }, secret ? 'Your password' : 'Type DELETE to confirm'), secret ? pass.box : word, say, go, h('a', { class: 'btn block', href: '#/account' }, 'Keep my account')));
}
/* Plain statements of what this app really does. Change them when the app changes. */
const LEGAL = {
  terms: ['Terms and Conditions', [
    ['What Krikbuzz is', 'Krikbuzz is a demo. Matches, players, scores, news stories and series tables are simulated, apart from one past match marked as real. Its ball-by-ball record comes from Cricsheet, under the Open Data Commons Attribution License 1.0. Team names are used only to make the demo easy to follow, and Krikbuzz is not connected to any team, league or cricket board.'],
    ['Tickets', 'Bookings are for show. No payment is taken, and a ticket does not let you into any real ground.'],
    ['Predictions', 'Predicting an over is free. Points have no cash value and there are no prizes. A prediction locks when the over starts.'],
    ['Your account', 'Keep your password and sign-in codes to yourself. You are responsible for what is done from your account. If you think someone else has your password, change it from Account.'],
    ['Chat', 'Be respectful. Abuse, threats, hate and sexual content are not allowed. Messages are checked automatically and can be blocked.'],
    ['Ask AI', 'Answers are written by a computer from the recorded balls. They can be wrong.'],
    ['Availability', 'The app is offered as it is. It can stop, change or lose saved data at any time.'],
  ]],
  privacy: ['Privacy Policy', [
    ['What we keep', 'Your name, your user ID, and the email or phone number you sign in with. We also keep your predictions, chat messages and demo ticket bookings, and a profile photo if you add one.'],
    ['How it is protected', 'Your email, phone number and photo are encrypted in our database. A photo is made smaller on your device first, which also removes the location saved in it. Your password is stored only as a scrambled hash that cannot be turned back into the password.'],
    ['Who can see it', 'Other fans can see your name, chat messages and leaderboard points. They never see your user ID, email, phone number or photo.'],
    ['What the admin can see', 'The person who runs Krikbuzz can see your name, your user ID, the day you joined and your chat messages, plus totals such as how many people are watching or how many seats are booked. The admin panel never shows an email, phone number, photo or password. The admin can remove a chat message, stop someone from chatting, or remove an account together with its predictions, messages, tickets and photo.'],
    ['Problem reports', 'If you use Report a Problem, we keep what you wrote, the page you came from and, if you are signed in, your name, so the person who runs Krikbuzz can fix it. It is encrypted, and it goes when your account is deleted.'],
    ['What we do not collect', 'We do not ask for or keep your location, contacts, date of birth, address, or bank or card details, and we do not track you on other sites. Your internet address is used for a short time to stop spam and password guessing, and is not saved with your account. Totals such as the most searched players never record who searched.'],
    ['Services we use', 'If you sign in with a code, your email or phone number goes to the company that delivers it. If you use Google sign-in, Google handles that step. Chat messages and Ask AI questions can be sent to an AI service to be checked or answered, without your name, email or phone number. If you ask a question by voice, your browser turns the speech into text, and we only receive the text. The company that hosts the site handles the traffic to it. An encrypted copy of our database is kept with a storage company, which cannot read it.'],
    ['On your device', 'The app saves your sign-in, the teams and players you follow and your settings in this browser. Signing out removes the sign-in. If you turn on match alerts, we keep the address and key your browser gives us for sending them, and, if you choose alerts only for what you follow, that list. They are not linked to your account.'],
    ['What we do not do', 'We do not show ads, and we do not sell your details.'],
    ['Your choices', 'You can change your name and phone number from Account at any time. You can also delete your account there. That removes your details, photo, predictions, chat messages and tickets at once. Your user ID is kept in a scrambled form, only so that nobody else can take it. Our encrypted copy keeps them until it is next replaced, which takes up to an hour.'],
  ]],
};
function legalView(which) {
  const [title, parts] = LEGAL[which];
  $('#view').replaceChildren(pageHead('Terms & Privacy Policy'), segBar('Terms or privacy', [['Terms', '#/terms', which === 'terms'], ['Privacy', '#/privacy', which === 'privacy']]), h('section', { class: 'card legal' }, h('h2', { class: 'legal-t' }, title), parts.map(([t, p]) => [h('h2', {}, t), h('p', {}, p)])));
}

/* ---------- sign in: Google, a code by email, or a code by phone ---------- */
const maskEmail = (e) => (e ? `${e.split('@')[0].slice(0, 1)}***@${e.split('@')[1]}` : '');
const maskPhone = (p) => (p ? (p.length <= 6 ? '••••' : `${p.slice(0, 3)}${'•'.repeat(p.length - 5)}${p.slice(-2)}`) : '');
function openAuth() { const here = location.hash || '#/'; if (!here.startsWith('#/signin')) sessionStorage.setItem('kb_next', here); location.hash = '#/signin'; }
function finishSignIn(r) {
  S.token = r.token; S.user = slimUser(r.user); S.acct = S.photo = null; localStorage.setItem('kb_token', r.token); localStorage.setItem('kb_user', JSON.stringify(S.user));
  paintAuth(); toast(`Welcome, ${r.user.name}`); loadPreds(); loadPhoto();
  const next = sessionStorage.getItem('kb_next') || '#/'; sessionStorage.removeItem('kb_next'); location.hash = next.startsWith('#/signin') ? '#/' : next; route(true);
}
let gsiLoad;
const loadGoogle = () => (gsiLoad ??= new Promise((ok, no) => { const sc = h('script', { src: 'https://accounts.google.com/gsi/client', async: true, onload: ok, onerror: () => { gsiLoad = null; no(new Error('Google did not load')); } }); document.head.append(sc); }));
async function signInView() {
  if (S.user) { location.hash = '#/account'; return; }
  const v = $('#view'), tok = S.nav; setTitle('Sign in'); let cfg = { google: null, email: false, phone: false };
  try { cfg = await api('/auth/config'); } catch {}
  if (tok !== S.nav) return;
  let step = 'choose', ch = null, to = '', timer = 0;
  const box = h('div'), form = (kids) => h('section', { class: 'card signin-card' }, kids), look = () => h('a', { class: 'btn block', href: '#/' }, 'Look around first');
  const say = h('p', { class: 'error', role: 'alert', hidden: true });
  const fail = (m) => { say.textContent = m; say.hidden = false; };
  const draw = () => { clearInterval(timer); say.hidden = true; setTitle(step !== 'code' ? 'Sign in' : ch === 'email' ? 'Check your email' : 'Check your phone'); box.replaceChildren(...(step === 'choose' ? choose() : [form({ password: passwordStep, target: targetStep, code: codeStep }[step]())])); const f = box.querySelector('input'); if (f) f.focus(); };
  const choice = (label, sub, ico, on, ok) => h('button', { class: 'signin-opt', type: 'button', disabled: !ok, onclick: on }, h('span', { class: 'signin-ico' }, ico), h('span', {}, h('b', {}, label), h('small', {}, ok ? sub : 'Not available yet')), ok ? h('span', { class: 'chev', 'aria-hidden': 'true' }, '›') : null);
  /* A fresh deploy has no email, SMS or Google keys yet. Without this, nobody could sign in until they are added. */
  function passwordStep() {
    let making = false;
    const name = h('input', { id: 'pName', autocomplete: 'name', maxlength: '50' }), email = h('input', { id: 'pEmail', type: 'email', autocomplete: 'email', maxlength: '254' }), pw = passBox('pPass', 'current-password'), pass = pw.input;
    const uid = idBox('pUser', () => { say.hidden = true; }), nameRow = h('div', { hidden: true }, h('label', { for: 'pName' }, 'Name'), name, h('label', { for: 'pUser' }, 'User ID'), uid.input, uid.say), title = h('h1', {}, 'Sign in'), go = h('button', { class: 'btn primary block', type: 'submit' }, 'Sign in');
    const swap = h('button', { class: 'btn quiet', type: 'button', onclick: () => { making = !making; nameRow.hidden = !making; say.hidden = true; pass.autocomplete = making ? 'new-password' : 'current-password'; title.textContent = go.textContent = making ? 'Create account' : 'Sign in'; swap.textContent = making ? 'I already have an account' : 'Create a new account'; } }, 'Create a new account');
    return [title, h('p', { class: 'p-lead' }, 'Use your email and a password of at least 8 characters.'),
      h('form', { class: 'signin-form', novalidate: true, onsubmit: async (e) => {
        e.preventDefault(); say.hidden = true; go.disabled = true; pw.hide(); // back to dots before it is sent
        try { finishSignIn(await api(`/auth/${making ? 'signup' : 'login'}`, { method: 'POST', body: making ? { name: name.value, username: uid.input.value, email: email.value, password: pass.value } : { email: email.value, password: pass.value } })); }
        catch (x) { fail(x.message); go.disabled = false; }
      } }, nameRow, h('label', { for: 'pEmail' }, 'Email address'), email, h('label', { for: 'pPass' }, 'Password'), pw.box, say, go), swap, cfg.google || cfg.email || cfg.phone ? back('‹ Other ways to sign in', () => { step = 'choose'; draw(); }) : null].filter(Boolean);
  }
  function choose() {
    if (!cfg.google && !cfg.email && !cfg.phone) return [form(passwordStep()), look()];
    const g = h('div', { class: 'gslot' });
    const googleBtn = cfg.google ? g : choice('Continue with Google', 'Use your Google account', h('b', { class: 'g-mark' }, 'G'), () => {}, false);
    if (cfg.google) loadGoogle().then(() => {
      window.google.accounts.id.initialize({ client_id: cfg.google, callback: async ({ credential }) => { try { finishSignIn(await api('/auth/google', { method: 'POST', body: { credential } })); } catch (e) { fail(e.message); } } });
      window.google.accounts.id.renderButton(g, { theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', width: Math.min(340, box.clientWidth - 40 || 320) });
    }).catch(() => { g.replaceChildren(h('p', { class: 'fine' }, 'Google sign-in could not load. Check your connection.')); });
    return [h('section', { class: 'card welcome-c' }, h('h1', {}, 'Welcome back'), h('p', {}, 'Sign in to predict overs, chat with fans and keep your tickets.')), h('section', { class: 'card' }, googleBtn,
      choice('Continue with email', 'We email you a 6-digit code', icon('mail'), () => { ch = 'email'; step = 'target'; draw(); }, cfg.email),
      choice('Continue with phone', 'We text you a 6-digit code', icon('phone'), () => { ch = 'phone'; step = 'target'; draw(); }, cfg.phone),
      choice('Use a password', 'Sign in with your email and password', icon('login'), () => { step = 'password'; draw(); }, true)), say, look()];
  }
  const back = (txt, on) => h('button', { class: 'btn quiet', type: 'button', onclick: on }, txt);
  function targetStep() {
    const email = ch === 'email', input = h('input', { id: 'sTarget', name: email ? 'email' : 'tel', type: email ? 'email' : 'tel', inputmode: email ? 'email' : 'tel', autocomplete: email ? 'email' : 'tel', maxlength: '60', required: true, placeholder: email ? 'you@gmail.com' : '+91 98765 43210', value: email ? '' : '+91 ' });
    const go = h('button', { class: 'btn primary block', type: 'submit' }, 'Send code');
    return [h('h1', {}, email ? 'Your email' : 'Your phone number'), h('p', { class: 'p-lead' }, email ? 'We will send a 6-digit code to this address.' : 'Include the country code. We will text you a 6-digit code.'),
      h('form', { class: 'signin-form', novalidate: true, onsubmit: async (e) => {
        e.preventDefault(); say.hidden = true; go.disabled = true; go.textContent = 'Sending…';
        try { const r = await api('/auth/otp/request', { method: 'POST', body: { channel: ch, target: input.value } }); to = { masked: r.to, target: input.value, resendIn: r.resendIn }; step = 'code'; draw(); }
        catch (x) { fail(x.message); go.disabled = false; go.textContent = 'Send code'; }
      } }, h('label', { for: 'sTarget' }, email ? 'Email address' : 'Mobile number'), input, say, go), back('‹ Other ways to sign in', () => { step = 'choose'; draw(); })];
  }
  function codeStep() {
    const input = h('input', { id: 'sCode', class: 'code-in', name: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', pattern: '[0-9]*', maxlength: '6', 'aria-label': '6-digit code', placeholder: '••••••' });
    const go = h('button', { class: 'btn primary block', type: 'submit' }, 'Verify and sign in'), again = h('button', { class: 'btn quiet', type: 'button', disabled: true }, '');
    let left = to.resendIn; const tick = () => { again.disabled = left > 0; again.textContent = left > 0 ? `Send a new code in ${left}s` : 'Send a new code'; left = Math.max(0, left - 1); };
    tick(); timer = setInterval(tick, 1000);
    const verify = async () => {
      if (!/^\d{6}$/.test(input.value)) return fail('Enter the 6-digit code');
      say.hidden = true; go.disabled = true; go.textContent = 'Checking…';
      try { finishSignIn(await api('/auth/otp/verify', { method: 'POST', body: { channel: ch, target: to.target, code: input.value } })); }
      catch (x) { fail(x.message); go.disabled = false; go.textContent = 'Verify and sign in'; input.select(); }
    };
    input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 6); if (input.value.length === 6) verify(); });
    again.onclick = async () => { again.disabled = true; try { const r = await api('/auth/otp/request', { method: 'POST', body: { channel: ch, target: to.target } }); left = r.resendIn; toast('A new code is on its way'); } catch (x) { fail(x.message); } };
    return [h('h1', {}, 'Enter your code'), h('p', { class: 'p-lead' }, `We sent a 6-digit code to ${to.masked}. It works for 5 minutes.`),
      h('form', { class: 'signin-form', novalidate: true, onsubmit: (e) => { e.preventDefault(); verify(); } }, input, say, go), again,
      back(`‹ Use a different ${ch === 'email' ? 'email' : 'number'}`, () => { step = 'target'; draw(); })];
  }
  v.replaceChildren(h('div', { class: 'signin' }, box)); draw();
}
function paintAuth() {
  const a = $('#acct'); a.replaceChildren(); a.className = 'acct'; a.onclick = null;
  if (S.user) { a.setAttribute('aria-label', `Account: ${S.user.name}`); a.href = '#/account'; a.append(face('av-sm', S.user.name)); }
  else { a.setAttribute('aria-label', 'Sign in'); a.href = '#/account'; a.classList.add('signin'); a.append('Sign in'); a.onclick = (e) => { e.preventDefault(); openAuth(); }; }
}
function signOut() { S.photo = null; S.token = S.user = S.acct = S.tickets = null; S.preds = []; S.editing = false; localStorage.removeItem('kb_token'); localStorage.removeItem('kb_user'); paintAuth(); toast('Signed out'); if (S.route.name === 'account') accountView(); else if (S.route.name === 'profile') location.hash = '#/account'; else route(true); }

/* ---------- wicket alerts ---------- */
/* keeps the server's copy of this browser's alert choice in step, so wickets arrive even with the app closed */
async function syncPush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
  const once = async () => {
    const reg = await navigator.serviceWorker.ready; let sub = await reg.pushManager.getSubscription();
    if (!S.alerts || Notification.permission !== 'granted') { if (sub) { await api('/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }); await sub.unsubscribe(); } return true; }
    const { key } = await api('/push/key'), mine = sub?.options?.applicationServerKey;
    if (mine && btoa(String.fromCharCode(...new Uint8Array(mine))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== key) { await sub.unsubscribe(); sub = null; } // made for a server that has since been set up again
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    await api('/push/subscribe', { method: 'POST', body: { endpoint: sub.endpoint, keys: sub.toJSON().keys, wk: S.prefs.wk, start: S.prefs.start, only: S.prefs.mine ? [...S.follow, ...S.followP].slice(0, 120) : null } }); return true;
  };
  for (const pause of [0, 3000, 8000]) { if (pause) await new Promise((r) => setTimeout(r, pause)); try { return await once(); } catch { /* the push service can be slow the first time */ } }
  return false; // no push service here: alerts still work while the app is open
}
/** Where alerts cannot be shown: on an iPhone they need the app on the Home Screen first. */
const noAlerts = () => (/iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone ? 'On an iPhone, first add Krikbuzz to your Home Screen, then open it from there' : 'This browser cannot show notifications');
function paintAlerts() { $('#alerts').setAttribute('aria-pressed', alertsOn()); }
const canNotify = 'Notification' in window, alertsOn = () => S.alerts && canNotify && Notification.permission === 'granted';
/** The bell on a match and the switch in Account both come here. Gives back whether notifications ended up on. */
async function setAlerts(on) {
  if (on && !canNotify) { toast(noAlerts()); return false; }
  if (on && Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') { toast('Notifications are blocked. Allow them for this site in your browser settings'); return false; }
  S.alerts = on; localStorage.setItem('kb_alerts', on ? '1' : '0'); paintAlerts(); toast(on ? 'Notifications are on' : 'Notifications are off');
  syncPush().then((ok) => { if (on && !ok && S.alerts) toast('Alerts work while Krikbuzz is open. This browser could not set them up for when it is closed'); }); return on;
}
$('#alerts').onclick = () => setAlerts(!alertsOn());
const recent = (b) => !b.ts || Date.now() - b.ts < 60000; // balls replayed after a reconnect are not news
async function alertUser(title, body, tag) {
  // no on-screen pop-up: match events show in the feed. Only a system notification, if the bell is on
  if (!S.alerts || !('Notification' in window) || Notification.permission !== 'granted') return;
  const o = { body, tag, silent: true };
  try { (await navigator.serviceWorker?.ready)?.showNotification(title, o); } catch { new Notification(title, o); }
}
let actx;
addEventListener('pointerdown', () => { if (!actx) { const A = window.AudioContext || window.webkitAudioContext; if (A) actx = new A(); } actx?.resume?.(); }, { once: true });
function fx(kind) {
  try {
    navigator.vibrate?.(kind === 'wicket' ? [120, 60, 120] : kind === 'six' ? [60, 40, 60, 40, 60] : [50]);
    if (!actx) return; const o = actx.createOscillator(), g = actx.createGain(); o.connect(g); g.connect(actx.destination);
    o.frequency.value = kind === 'wicket' ? 196 : kind === 'six' ? 880 : 523; g.gain.setValueAtTime(0.06, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.25); o.start(); o.stop(actx.currentTime + 0.26);
  } catch {}
}
/** Whether a match passes the "only what I follow" setting. */
const minePass = (no) => !S.prefs.mine || !(S.follow.length || S.followP.length) || followsMatch(no) || playersIn(no).length > 0;
/** Wickets, 25s, 50s and 100s, with a buzz or beep. Only my teams, if that is switched on and I follow any. */
function ballEvents(b) {
  if (!recent(b)) return;
  const no = Math.ceil(b.innings / 2), mine = minePass(no), P = S.prefs;
  const star = b.wicket && P.pl ? (followingP(b.dismissed) ? `${b.dismissed} is out` : followingP(b.bowler) && !/run/i.test(b.wicketType ?? '') ? `${b.bowler} takes a wicket` : null) : null;
  if (star) alertUser(star, `${b.battingTeam} ${b.score.runs}/${b.score.wickets}`, `w${b.seq}`); else
  if (b.wicket && P.wk && mine) alertUser(`Wicket! ${b.score.runs}/${b.score.wickets}`, `${b.dismissed} is out`, `w${b.seq}`);
  if (((P.ms && mine) || (P.pl && followingP(b.batter))) && b.runs > 0 && b.extraType !== 'wd') {
    const total = S.inn.filter((x) => x.innings === b.innings && x.batter === b.batter && x.seq <= b.seq).reduce((n, x) => n + x.runs, 0);
    for (const th of [25, 50, 100]) if (total - b.runs < th && total >= th) alertUser(`${b.batter} reaches ${th}`, '', `m${b.seq}`);
  }
  if (P.sound && (b.wicket || b.runs === 4 || b.runs === 6)) fx(b.wicket ? 'wicket' : b.runs === 6 ? 'six' : 'four');
}
async function share() {
  const r = S.route; let text = document.title; const url = location.href;
  if (r.name === 'match' && S.m) { const c = sc(), t = c.total; text = `${matchLabel(liveNo())}: ${battingTeam(S.m.innings).name} ${t.runs}/${t.wickets} (${t.overs}). ${liveStatus(S.m, c)}`; }
  else if (r.name === 'result' && S.past) text = `${matchLabel(r.no)}: ${S.past.r.result}`;
  try { if (navigator.share) return await navigator.share({ title: 'Krikbuzz', text, url }); await navigator.clipboard.writeText(`${text} ${url}`); toast('Link copied'); }
  catch (e) { if (e.name !== 'AbortError') toast('Could not share from here'); }
}
$('#share').onclick = share;
/** The settings pages: match, theme, alerts and language. */
function settingsView(which) {
  const sw = (k, label, hint) => { const id = `pf-${k}`; return h('label', { class: 'li sw-row', for: id }, h('span', { class: 'li-m' }, h('b', {}, label), hint ? h('small', {}, hint) : null), h('input', { id, type: 'checkbox', role: 'switch', checked: S.prefs[k], onchange: (e) => setPref(k, e.target.checked) })); };
  const size = (k, t) => h('button', { type: 'button', class: 'inns-b', 'aria-pressed': S.prefs.text === k, onclick: (e) => { setPref('text', k); e.currentTarget.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); } }, t);
  const choice = (name, list, now, on) => h('fieldset', { class: 'card pick-one' }, h('legend', { class: 'sr-only' }, name), list.map(([k, t, hint]) => h('label', { class: 'li' }, h('span', { class: 'li-m' }, h('b', { lang: name === 'Languages' ? k : null }, t), hint ? h('small', {}, hint) : null), h('input', { type: 'radio', name: 'pick', value: k, checked: k === now, onchange: () => on(k) }))));
  const pages = {
    match: () => [pageHead('Match Settings'), listCard(sw('sound', 'Sound and vibration', 'On a wicket, four or six'), menuRow('replay', 'Show welcome screen', null, replayWelcome)), subHead('Text size'), h('div', { class: 'innsw', role: 'group', 'aria-label': 'Text size' }, size('normal', 'Normal'), size('large', 'Large'))],
    theme: () => [pageHead('App Theme'), choice('App Theme', THEMES, S.prefs.theme, (k) => setPref('theme', k))],
    alerts: () => [pageHead('Notification Settings'),
      listCard(h('label', { class: 'li sw-row', for: 'pf-on' }, h('span', { class: 'li-m' }, h('b', {}, 'Turn on notifications'), h('small', {}, 'Off means nothing below is sent')), h('input', { id: 'pf-on', type: 'checkbox', role: 'switch', checked: alertsOn(), onchange: async (e) => { const el = e.target; el.checked = await setAlerts(el.checked); } })),
        sw('wk', 'Wickets'), sw('ms', 'Milestones', 'A batter reaching 25, 50 or 100'), sw('start', 'Match start'), sw('pl', 'Players I follow', 'When they start a match, reach a milestone, take a wicket or get out'), sw('mine', 'Only what I follow', S.follow.length || S.followP.length ? 'Skip matches without my teams or players' : 'Follow a team or player first')),
      footNote('Wickets and match starts can arrive even when Krikbuzz is closed. The rest arrive while it is open.')],
    language: () => [pageHead('Languages'), choice('Languages', LANGUAGES, WORDS ? LANG : 'en', (k) => { setPref('lang', k); location.reload(); }), footNote('Changes the menus, headings and buttons. Player names, commentary and news stay in English.')],
  };
  $('#view').replaceChildren(h('div', { class: 'settings' }, pages[which]()));
}

/* ---------- router ---------- */
function parseRoute() {
  const [a, b, c] = location.hash.replace(/^#\/?/, '').split('/');
  if (a === 'match') return { name: 'match', tab: TABS.includes(b) || MORE.includes(b) ? b : 'summary' };
  if (a === 'result' && Number(b) > 0) return { name: 'result', no: Number(b), tab: TABS.includes(c) ? c : 'summary' };
  if (a === 'event' && Number(b) > 0) return { name: 'event', no: Number(b), tab: EVENT_TABS.includes(c) ? c : 'overview' };
  if (a === 'series' && /^\d{4}$/.test(b ?? '')) return { name: 'serieslist', year: Number(b) };
  if (a === 'tests' && c) return { name: 'tests', slug: b, year: c };
  if (a === 'test' && b) return { name: 'test', id: b };
  if (a === 'rankings') { const d = location.hash.split('/')[4], side = b === 'women' ? 'women' : 'men', kind = [d, c].find((x) => RANKS.some(([k]) => k === x)) ?? 'teams'; return { name: 'rankings', side, format: formatsOf(side).some(([k]) => k === c) ? c : 'odi', kind }; }
  if (a === 'settings') return { name: 'settings', which: ['match', 'theme', 'alerts', 'language'].includes(b) ? b : 'match' };
  if (a === 'players' || a === 'teams') return { name: 'people', kind: a === 'players' ? 'player' : 'team' };
  if (a === 'series' || a === 'stats') { const d = location.hash.split('/')[4]; return a === 'series' && b ? { name: 'series', slug: b, tab: c || 'overview', key: d } : { name: 'serieslist' }; }
  if (a === 'team' && b) return { name: 'team', slug: b };
  if (a === 'player' && b) { let n = b; try { n = decodeURIComponent(b); } catch {} return { name: 'player', who: n }; }
  if (a === 'real') return { name: 'real' };
  if (a === 'admin') location.replace('/admin'); // it used to live here
  if (a === 'signin') return { name: 'signin' };
  if (['news', 'tickets', 'ask', 'play', 'account', 'profile', 'fixtures', 'report', 'password', 'delete', 'terms', 'privacy'].includes(a)) return { name: a };
  return { name: 'home' };
}
function route(keepScroll = false) {
  if (!['report', 'account'].includes(S.route.name)) S.cameFrom = route.at; route.at = location.hash; // so a report can say which page it is about
  stopRecap(); recaps.clear(); S.route = parseRoute(); S.nav++; S.editing = false;
  const r = S.route, titles = { home: '', match: ' · Match centre', result: ' · Result', event: ' · Overview and tickets', account: ' · Account', profile: ' · Your details', settings: ' · Settings', fixtures: ' · Fixtures', report: ' · Report a Problem', password: ' · Change password', delete: ' · Delete my account', rankings: ' · Rankings', people: r.kind === 'player' ? ' · Players' : ' · Teams', terms: ' · Terms and Conditions', privacy: ' · Privacy Policy', news: ' · News', tickets: ' · Tickets', ask: ' · Ask AI', play: ' · Play', series: ' · Series', serieslist: ' · Series', tests: ' · Test series', test: ' · Test match', real: ' · Real match', signin: ' · Sign in', team: ' · Team', player: ' · Player' };
  document.title = `Krikbuzz${titles[r.name]}`;
  const top = ['home', 'news', 'play', 'account'].includes(r.name), navOf = { signin: 'account', account: 'account', profile: 'account', settings: 'account', fixtures: 'account', report: 'account', rankings: 'account', people: 'account', password: 'account', delete: 'account', terms: 'account', privacy: 'account', home: 'home', series: 'home', serieslist: 'home', tests: 'home', test: 'home', real: 'home', team: 'home', player: 'home', match: 'home', result: 'home', event: 'home', news: 'news', tickets: 'account', ask: 'account', play: 'play' }[r.name];
  document.querySelectorAll('.tabbar a').forEach((a) => (a.dataset.nav === navOf ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const onMatch = ['match', 'result', 'event'].includes(r.name); document.body.classList.toggle('pg', !onMatch); document.body.dataset.page = r.name; $('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--m-red').trim() || '#d3122e'; $('#barTitle').hidden = r.name === 'home'; setTitle('');
  $('#acct').style.visibility = r.name === 'signin' ? 'hidden' : ''; // that page already has the form
  $('#back').hidden = top; $('#alerts').hidden = r.name !== 'match'; $('#share').hidden = !['match', 'result', 'event', 'team', 'player', 'series'].includes(r.name);
  if (gone(r.name) && r.name !== 'tickets') $('#view').replaceChildren(emptyCard('This part of Krikbuzz is switched off right now.'), h('a', { class: 'btn more', href: '#/' }, 'Back to matches'));
  else if (r.name === 'home') homeView(); else if (r.name === 'match') mountMatch(r.tab); else if (r.name === 'result') mountResult(r.no, r.tab); else if (r.name === 'event') mountEvent(r.no); else if (r.name === 'series') seriesView(r.slug, r.tab, r.key); else if (r.name === 'serieslist') seriesListView(r.year); else if (r.name === 'tests') testSeriesView(r.slug, r.year); else if (r.name === 'test') testView(r.id); else if (r.name === 'real') realView(); else if (r.name === 'rankings') rankingsView(r.side, r.format, r.kind); else if (r.name === 'people') peopleView(r.kind); else if (r.name === 'team') teamView(r.slug); else if (r.name === 'player') playerView(r.who); else if (r.name === 'signin') signInView(); else if (r.name === 'news') newsView(); else if (r.name === 'tickets') ticketsView(); else if (r.name === 'ask') askView(); else if (r.name === 'play') playView(); else if (r.name === 'password') passwordView(); else if (r.name === 'profile') profileView(); else if (r.name === 'settings') settingsView(r.which); else if (r.name === 'fixtures') fixturesView(); else if (r.name === 'report') reportView(); else if (r.name === 'delete') deleteView(); else if (LEGAL[r.name]) legalView(r.name); else accountView();
  if (!keepScroll) { scrollTo(0, 0); $('#main').focus({ preventScroll: true }); }
}
$('#back').onclick = () => { if (history.length > 1) history.back(); else location.hash = '#/'; };
addEventListener('hashchange', () => route());

/* ---------- the intro film, then a welcome page on the first visit ---------- */
const boot = $('#boot'), welcome = $('#welcome');
function enterApp() { sessionStorage.setItem('kb_boot', '1'); localStorage.setItem('kb_welcome', '1'); boot.classList.add('out'); welcome.classList.add('out'); setTimeout(() => { boot.remove(); welcome.remove(); }, 600); }
function showWelcome() { welcome.classList.remove('out'); boot.classList.add('out'); $('#wGo').focus({ preventScroll: true }); }
if (sessionStorage.getItem('kb_boot')) { boot.remove(); welcome.remove(); }
else {
  const first = !localStorage.getItem('kb_welcome'); let done = false;
  const next = () => { if (done) return; done = true; first ? showWelcome() : enterApp(); };
  const film = $('#bootFilm'); let playing = false;
  const still = () => { if (done || playing) return; boot.classList.add('still'); setTimeout(next, 1700); }; // no film: the logo, as short as before
  boot.addEventListener('click', next); film.addEventListener('ended', next); film.addEventListener('error', still);
  film.addEventListener('playing', () => { if (playing) return; playing = true; boot.classList.remove('still'); setTimeout(next, 14000); }); // a film that gets stuck half way does not hold the app
  if (matchMedia('(prefers-reduced-motion:reduce)').matches || navigator.connection?.saveData) still();
  else { film.muted = true; film.src = film.dataset.src; film.play().catch(still); setTimeout(still, 4000); }
  $('#wGo').onclick = enterApp;
}
if ('serviceWorker' in navigator && !navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => fetchResults(), { once: true }); // the first visit loaded its results before anything could keep them
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').then(() => S.alerts && syncPush()).catch(() => {}); // re-sent on every visit: the server may have been redeployed
$('#main').tabIndex = -1;
paintAuth(); paintAlerts(); route(); loadPhoto();
await Promise.all([load(), fetchResults()]); connect();
