import { REAL } from '/real.js';
import { TEAMS, registerContent, registerSeasons, registerToss, registerBattingFirst, buildScorecard, creaseOf, fixtureOf, teamNow, battingTeam, battingFirst, currentSeries, seriesOf, testCalendar, TEST_SERIES } from '/shared/game.js';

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
const S = { m: null, inn: [], lastSeq: 0, user: slimUser(JSON.parse(localStorage.getItem('kb_user') || 'null')),
  route: { name: 'home' }, tab: 'summary', nav: 0, filter: 'all', results: null, resErr: false, past: null, acct: null, editing: false,
  chat: [], sending: [], board: null, preds: [], summary: null, pick: null,
  alerts: localStorage.getItem('kb_alerts') === '1', loading: true, loadErr: null, fresh: 0, conn: 'wait' };
const PREFS = { wk: true, ms: true, start: false, mine: false, pl: true, sound: false, text: 'normal', theme: 'light', lang: 'en' };
S.prefs = { ...PREFS, ...JSON.parse(localStorage.getItem('kb_prefs') || '{}') };
S.follow = JSON.parse(localStorage.getItem('kb_follow') || '[]');
S.followP = JSON.parse(localStorage.getItem('kb_follow_p') || '[]');
 S.photo = null;
/* What the admin changed: extra series, player names, and the parts of the app that are off. */
S.hidden = JSON.parse(localStorage.getItem('kb_hidden') || '[]');
 S.part = JSON.parse(localStorage.getItem('kb_part') || '{}');
 S.early = localStorage.getItem('kb_early') === '1';
/* A feature can be on for a part of the fans first. This browser draws a number once and compares, so the server never keeps who sees what. */
const dice = (() => { let n = localStorage.getItem('kb_dice'); if (!n) localStorage.setItem('kb_dice', n = String(Math.floor(Math.random() * 1e9))); return (k) => [...`${k}${n}`].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 100; })();
const off = (k) => S.hidden.includes(k) || (S.part[k] > 0 && !S.early && dice(k) >= S.part[k]), PART = { news: 'news', play: 'play', ask: 'ask', tickets: 'tickets', rankings: 'rankings', tests: 'tests', test: 'tests', real: 'real', predict: 'play', leaderboard: 'play', chat: 'chat' }, gone = (name) => !!PART[name] && off(PART[name]);
function paintNav() { document.querySelectorAll('.tabbar a').forEach((a) => { a.parentElement.hidden = gone(a.dataset.nav); }); }
function learn({ content, seasons }) {
  if (content) {
    const key = JSON.stringify(content); S.content = content;
    if (key !== learn.key) {
      const was = TEAMS.map((t) => [...t.players]); learn.key = key; registerContent(content); S.hidden = content.hidden; localStorage.setItem('kb_hidden', JSON.stringify(S.hidden)); S.part = content.part ?? {}; localStorage.setItem('kb_part', JSON.stringify(S.part)); paintNav(); applyPrefs(); S.testsAt = 0; applyLook(content);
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
function applyPrefs() { const r = document.documentElement; r.dataset.text = S.prefs.text; r.toggleAttribute('data-night', !off('dark') && (S.prefs.theme === 'dark' || (S.prefs.theme === 'auto' && night.matches))); }
night.addEventListener('change', applyPrefs);
applyPrefs();
 paintNav();
 welcomeWords();

/* ---------- helpers ---------- */
/* Pictures come from a CDN when the server names one (a copy of this version near the visitor). If it does not answer, our own server does. */
const CDN = document.querySelector('meta[name=cdn]')?.content ?? '', far = (src) => (CDN && /^\/(teams\/)?[\w-]+\.(svg|webp)$/.test(src) ? CDN + src : src);
const ownIfLost = (img) => { const near = () => { if (img.src.startsWith(CDN)) img.src = img.src.slice(CDN.length); }; if (img.complete && !img.naturalWidth) near(); else img.addEventListener('error', near, { once: true }); };
if (CDN) document.querySelectorAll('img').forEach((i) => { if (i.src.startsWith(CDN)) ownIfLost(i); });
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag); if (CDN && tag === 'img' && attrs.src && far(attrs.src) !== attrs.src) { attrs = { ...attrs, src: far(attrs.src) }; el.addEventListener('error', () => { el.src = el.src.slice(CDN.length); }, { once: true }); }
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('aria-') && typeof v === 'boolean') { el.setAttribute(k, String(v)); continue; } // aria states need the words true and false
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'class') el.className = v; else el.setAttribute(k, v === true ? '' : k === 'aria-label' || k === 'placeholder' ? tr(v) : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(tr(String(k))));
  return el;
}
const icon = (id) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); const u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', `#i-${id}`); s.append(u); return s; };
/* The session is a cookie that no script can read, this one included. `x-krikbuzz` is a header no other site can send, so the cookie works only from this page. */
const OWN = { 'x-krikbuzz': '1' };
/** Someone who signed in before the cookie existed still has a token in this browser: swapped once, then thrown away. A sign-out that happened offline is finished here too. */
const moved = (async () => {
  const old = localStorage.getItem('kb_token');
  try {
    if (localStorage.getItem('kb_out')) { await fetch('/api/auth/logout', { method: 'POST', headers: OWN }); localStorage.removeItem('kb_out'); }
    if (old) { const r = await fetch('/api/auth/cookie', { method: 'POST', headers: { ...OWN, authorization: `Bearer ${old}` } }); if (r.ok || r.status === 401) localStorage.removeItem('kb_token'); }
  } catch { /* offline: at the next visit */ }
})();
async function api(path, { method = 'GET', body } = {}) {
  await moved; const who = S.user?.id;
  const res = await fetch(`/api${path}`, { method, headers: { 'content-type': 'application/json', ...OWN }, body: body ? JSON.stringify(body) : undefined }).catch(() => { S.cut = true; throw Object.assign(new Error('No connection. Check your internet'), { known: true }); });
  S.cut = [502, 503, 504].includes(res.status); const data = await res.json().catch(() => ({}));
  if (res.status === 401 && data.error?.code === 'unauthorized' && who && S.user?.id === who) signOut('You were signed out. Sign in again'); // the session ended on the server
  if (!res.ok) throw Object.assign(new Error(data.error?.message || `Request failed (${res.status})`), { status: res.status, code: data.error?.code, retry: res.headers.get('retry-after'), known: true });
  return data;
}
/* Faults in the app itself are sent to the person who runs it: the message, the place in the code and the page. Never who it was. */
let faults = 0;
function report(e) { if (!e || e.known || e.name === 'AbortError' || e.name === 'NotAllowedError' || ++faults > 5 || /fetch|import|Load failed/i.test(e.message ?? '')) return; fetch('/api/errors', { method: 'POST', headers: { 'content-type': 'application/json', ...OWN }, body: JSON.stringify({ message: `${e.name ?? 'Error'}: ${e.message ?? e}`, stack: e.stack, page: location.hash }) }).catch(() => {}); }
addEventListener('error', (e) => report(e.error));
 addEventListener('unhandledrejection', (e) => report(e.reason));
function toast(msg) { const t = $('#toast'); t.textContent = tr(msg); t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 3500); }
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const learnOrder = (no, toss, firstName) => { if (toss) registerToss(no, toss); else if (firstName) registerBattingFirst(no, firstName); };
const sc = () => (S.m ? buildScorecard(S.inn, S.m.innings, creaseOf(S.inn, S.m.innings)) : null);
const matchLabel = (no) => `${fixtureOf(no).competition} · Match ${no}`;
const liveNo = () => Math.ceil((S.m?.innings ?? 1) / 2);
const teamBy = (name) => TEAMS.find((t) => t.name === name);
const following = (slug) => S.follow.includes(slug);
const followsMatch = (no) => fixtureOf(no).teams.some((t) => following(t.slug));
const favTag = (no) => (followsMatch(no) ? h('span', { class: 'fav-tag' }, '★ My team') : null);
const followingP = (name) => S.followP.includes(name);
const playersIn = (no) => { const all = fixtureOf(no).teams.flatMap((t) => t.players); return S.followP.filter((n) => all.includes(n)); };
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
/* Series dates are whole days, so they are read in UTC and look the same in every time zone. */
const dayMonth = (ts, year) => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
const yearOf = (ts) => new Date(ts).getUTCFullYear();
setInterval(() => { refreshEta(); refreshNow(); }, 15000);
const initial = (s) => (s || '?').trim()[0].toUpperCase();

/* ---------- pieces every page shares ---------- */
const setTitle = (t) => { $('#barTitle').textContent = tr(t); };
const emptyCard = (...what) => card(null, h('div', { class: 'empty' }, what));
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
/* Ask, Chat, Squads and Overview do not change with each ball. Rebuilding them would wipe what a fan is typing or reading. Squads and Overview follow the match. */
const STILL = { ask: false, chat: false, squads: true, overview: true, table: true, h2h: true };
function panelKey() {
  return STILL[S.tab] ? `${S.tab}${liveNo()}` : S.tab;
}
const clock = (ts) => (ts ? new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '');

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
/** Grey shapes in the form of what is coming: score cards, a list, a table or a text. */
const skel = (kind = 'cards') => {
  const bar = (w, hi = 12) => h('i', { style: `width:${w}%;height:${hi}px` }), dot = (n = 40) => h('i', { class: 'o', style: `width:${n}px;height:${n}px` }), many = (n, f) => Array.from({ length: n }, (_, k) => f(k));
  const shape = { cards: () => many(2, () => h('div', { class: 'sk-c' }, bar(45), h('div', { class: 'sk-two' }, h('span', {}, dot(52), bar(60)), h('span', {}, dot(52), bar(60))), bar(70))),
    rows: () => h('div', { class: 'sk-c' }, many(6, (k) => h('div', { class: 'sk-r' }, dot(), h('span', {}, bar([55, 40, 62, 48, 58, 44][k], 14), bar(30, 10))))),
    table: () => h('div', { class: 'sk-c' }, many(7, (k) => h('div', { class: 'sk-t' }, bar(k ? 42 : 25), bar(8), bar(8), bar(8)))),
    text: () => h('div', { class: 'sk-c' }, bar(70, 20), bar(100), bar(96), bar(98), bar(60)) }[kind]();
  return h('div', { class: 'sk', role: 'status', 'aria-busy': 'true', 'aria-label': 'Loading' }, shape, h('p', { class: 'sk-slow' }, 'Still loading. Your connection looks slow.'));
};
/** No internet, or the server cannot be reached: a page of its own that opens what was asked for as soon as the connection is back. */
const cutBox = (retry) => { const off_ = navigator.onLine === false; return h('section', { class: 'card cut', role: 'alert' }, h('span', { class: 'cut-ico' }, icon('nonet')), h('h2', {}, off_ ? 'No internet' : 'Can’t reach Krikbuzz'), h('p', {}, off_ ? 'Check your Wi-Fi or mobile data. This page opens by itself when you are back online.' : 'The connection is slow or was cut. This page opens by itself as soon as it works again.'), h('span', { class: 'cut-bar', 'aria-hidden': 'true' }), h('button', { class: 'btn primary cut-go', type: 'button', onclick: retry }, 'Try again')); };
let trying = false;
async function tryAgain() { const all = [...document.querySelectorAll('.cut-go')]; if (!all.length || trying || document.hidden || navigator.onLine === false) return; trying = true; try { if ((await fetch('/api/health', { cache: 'no-store' })).ok) { S.cut = false; all.forEach((b) => b.isConnected && b.click()); } } catch { /* still cut off */ } trying = false; }
setInterval(tryAgain, 4000); addEventListener('online', () => setTimeout(tryAgain, 300));
const errBox = (msg, retry) => (navigator.onLine === false || S.cut) ? cutBox(retry) : h('div', { class: 'error', role: 'alert' }, msg, ' ', h('button', { class: 'btn', style: 'margin-left:8px', onclick: retry }, 'Try again'));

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
  if (S.loadErr && !S.m && !S.results?.length && (S.cut || navigator.onLine === false)) return body.replaceChildren(cutBox(() => { load(); fetchResults(); })); // one message, not one for every section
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
    else if (m.type === 'chat') { if (!S.chat.some((c) => c.id === m.id)) { const t = m.userId === S.user?.id && S.sending.find((x) => x.text === m.text); if (t) sent(t, m); else S.chat.push(m); if (!t && S.route.name === 'match' && S.tab === 'chat') appendChat(m); } }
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
const card = (title, body, link) => h('section', { class: 'card' }, title ? h('div', { class: 'card-h' }, h('span', {}, title), link) : null, body);
/* the first innings of this match, fetched once when the chase needs it */
async function loadPrev() {
  const m = S.m, key = m.innings; if (S.prevInn?.key === key) return S.prevInn.balls;
  const bl = (await api(prevUrl(m.inningsStartSeq).slice(4))).balls;
  S.prevInn = { key, balls: bl.filter((b) => b.innings === key - 1) }; return S.prevInn.balls;
}
const subHead = (t, note) => h('div', { class: 'sub-h' }, h('h2', {}, t), note ? (note.nodeType ? note : h('span', {}, note)) : null);
/* ---------- the two tables every match screen shares ---------- */
const avatar = (n, side) => h('span', { class: `pav s${side}`, 'aria-hidden': 'true' }, n.split(' ').map((w) => w[0]).slice(0, 2).join(''));
async function loadPreds() { if (!S.user) return; try { const got = (await api(`/matches/${MATCH}/predictions/me`)).predictions; S.preds = [...S.preds.filter((x) => x.waiting && !got.some((y) => y.innings === x.innings && y.over === x.over)), ...got]; repaint('predict'); } catch {} }
async function loadBoard() { try { S.board = (await api(`/matches/${MATCH}/leaderboard`)).leaderboard; } catch { S.board = []; } repaint('leaderboard'); }

const bubble = (m) => { const mine = S.user && m.userId === S.user.id; return m.el = h('div', { class: `bub${mine ? ' mine' : ''}${m.waiting ? ' waiting' : ''}` }, mine ? null : avatar(m.name, 0), h('div', { class: 'bub-b' }, mine ? null : h('span', { class: 'who' }, m.name), h('p', {}, document.createTextNode(m.text))), h('time', {}, m.waiting ? 'Sending…' : clock(m.ts))); };
/** A message that was shown before the server had it is now the real one, or is taken back. */
function sent(t, m) { S.sending = S.sending.filter((x) => x !== t); const el = t.el; if (m && !S.chat.some((c) => c.id === m.id)) { S.chat.push(m); el?.replaceWith(bubble(m)); } else el?.remove(); }
function appendChat(m) { const l = $('#chatList'); if (!l) return; l.querySelector('.empty')?.remove(); const stick = l.scrollTop + l.clientHeight >= l.scrollHeight - 48; l.append(bubble(m)); if (stick) l.scrollTop = l.scrollHeight; }
async function loadChat() { try { const r = await api(`/matches/${MATCH}/chat`); const ids = new Set(S.chat.map((c) => c.id)); S.chat = [...r.messages.filter((x) => !ids.has(x.id)), ...S.chat].sort((a, b) => a.id - b.id); } catch {} if (S.route.name === 'match' && S.tab === 'chat') renderPanel(); }
function miniScore() {
  return S.m ? liveCard({ id: 'mini', sub: S.route.name === 'news' }) : S.loadErr ? h('div', { id: 'mini' }, waiting('the live match')) : h('div', { id: 'mini', class: 'skeleton', style: 'height:140px;margin-bottom:14px' });
}
const paintMini = () => { const el = $('#mini'); if (el) el.replaceWith(miniScore()); };
/* ---------- Test cricket ---------- */
const testDates = (m) => `${dayMonth(m.start)} – ${dayMonth(m.end, true)}`, testLine = (m) => (m.state === 'soon' ? `Starts ${dayMonth(m.start, true)}` : m.line);
const testBadge = (m) => (m.state === 'live' ? (/^Day/.test(m.day) ? h('span', { class: 't-live' }, m.day) : h('span', {}, m.day)) : h('span', {}, m.state === 'done' ? 'Result' : 'Upcoming'));
const testRows = (m) => m.teams.map((t) => h('div', { class: `t-row${m.winner && m.winner !== t.name ? ' lost' : ''}` }, h('img', { src: t.logo, alt: '', width: 34, height: 34 }), h('b', {}, t.name), h('span', {}, m.state === 'soon' ? '' : t.scores.join(' & ') || 'Yet to bat')));
const testCard = (m, sub = `${m.series} · ${m.title}`) => h('a', { class: 'score-card mlink t-card', href: `#/test/${m.id}`, 'aria-label': `${sub}, ${m.teams.map((t) => `${t.name} ${t.scores.join(' and ')}`).join(', ')}, ${testLine(m)}. Open scorecard` },
  h('div', { class: 'sc-sub' }, h('span', {}, sub), h('span', { class: 't-state' }, testBadge(m))), testRows(m), h('div', { class: 'sc-line' }, testLine(m)));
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
const RANKS = [['teams', 'Team'], ['batting', 'Batter'], ['bowling', 'Bowler'], ['allRounders', 'All Rounder']], FORMATS = [['odi', 'ODI'], ['t20i', 'T20I'], ['test', 'Test']]; // women play no ranked Tests
const formatsOf = (side) => (side === 'women' ? FORMATS.slice(0, 2) : FORMATS);
/* ---------- profile photo: picked up to 20 MB, shrunk here, seen only by its owner ---------- */
const PHOTO_MAX = 20 * 1024 * 1024;
const face = (cls, name) => h('span', { class: cls, 'aria-hidden': 'true' }, S.photo ? h('img', { src: S.photo, alt: '' }) : initial(name));
const showPhoto = () => { paintAuth(); if (['account', 'profile'].includes(S.route.name)) { document.querySelectorAll('.acc-av').forEach((e) => e.replaceWith(face('acc-av', S.user.name))); const r = $('.photo-row'); if (r) r.replaceWith(photoRow()); } };
async function loadPhoto() {
  const t = S.user?.id; if (!t) return; await moved;
  try {
    const r = await fetch('/api/me/photo', { headers: OWN }); if (r.status !== 200) return;
    const url = await toUrl(await r.blob()); if (S.user?.id === t) { S.photo = url; showPhoto(); }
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
    const t = S.user?.id;
    try {
      const r = await fetch('/api/me/photo', { method: 'PUT', headers: { ...OWN, 'content-type': 'image/jpeg' }, body: small });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error?.message || 'Try again');
      const url = await toUrl(small); if (S.user?.id !== t) return; S.photo = url; showPhoto(); toast('Photo saved');
    } catch (e) { toast(`Photo not saved. ${e.message}`); }
  }
}
async function removePhoto() { try { await api('/me/photo', { method: 'DELETE' }); S.photo = null; showPhoto(); toast('Photo removed'); } catch (e) { toast(e.message); } }
const photoRow = () => h('div', { class: 'photo-row' }, face('acc-av', S.user.name), h('div', {}, h('div', { class: 'photo-acts' }, h('button', { class: 'btn', type: 'button', onclick: pickPhoto }, S.photo ? 'Change photo' : 'Add photo'), S.photo ? h('button', { class: 'btn quiet', type: 'button', onclick: removePhoto }, 'Remove') : null), h('small', {}, 'JPG, PNG or WebP, up to 20 MB. Only you can see it.')));
function openAuth() { const here = location.hash || '#/'; if (!here.startsWith('#/signin')) sessionStorage.setItem('kb_next', here); location.hash = '#/signin'; }
function paintAuth() {
  const a = $('#acct'); a.replaceChildren(); a.className = 'acct'; a.onclick = null;
  if (S.user) { a.setAttribute('aria-label', `Account: ${S.user.name}`); a.href = '#/account'; a.append(face('av-sm', S.user.name)); }
  else { a.setAttribute('aria-label', 'Sign in'); a.href = '#/account'; a.classList.add('signin'); a.append('Sign in'); a.onclick = (e) => { e.preventDefault(); openAuth(); }; }
}
function signOut(why) {
  const gone_ = typeof why === 'string'; S.photo = null; S.user = S.acct = S.tickets = null; S.preds = []; S.sending = []; S.editing = false; S.early = false; for (const k of ['kb_token', 'kb_user', 'kb_early']) localStorage.removeItem(k);
  if (!gone_) { localStorage.setItem('kb_out', '1'); fetch('/api/auth/logout', { method: 'POST', headers: OWN }).then(() => localStorage.removeItem('kb_out'), () => {}); } // without a connection it is finished at the next visit
  paintAuth(); toast(gone_ ? why : 'Signed out'); if (S.route.name === 'account') accountView(); else if (S.route.name === 'profile') location.hash = '#/account'; else route(true);
}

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
    const save = () => api('/push/subscribe', { method: 'POST', body: { endpoint: sub.endpoint, keys: sub.toJSON().keys, wk: S.prefs.wk, start: S.prefs.start, only: S.prefs.mine ? [...S.follow, ...S.followP].slice(0, 120) : null } });
    try { await save(); } catch (e) { if (e.code !== 'ended') throw e; await sub.unsubscribe(); sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }); await save(); } // the push service had ended it: a new one takes its place
    return true;
  };
  for (const pause of [0, 3000, 8000]) { if (pause) await new Promise((r) => setTimeout(r, pause)); try { return await once(); } catch { /* the push service can be slow the first time */ } }
  return false; // no push service here: alerts still work while the app is open
}
/** Sends one real alert through the push service to this very device, and gives back in words how far it got. */
async function testAlert() {
  if (!alertsOn() && !(await setAlerts(true))) return canNotify ? 'Notifications are blocked. Allow them for this site in your browser settings' : noAlerts();
  if (!(await syncPush())) return 'This browser could not set up alerts for when the app is closed. Chrome on Android works, or an iPhone with Krikbuzz on the Home Screen';
  let heard_, late; const came = new Promise((done) => { heard_ = (e) => { if (e.data?.type === 'test-alert') done(true); }; navigator.serviceWorker.addEventListener('message', heard_); late = setTimeout(() => done(false), 20000); }); navigator.serviceWorker.startMessages?.();
  try {
    const send = async () => api('/push/test', { method: 'POST', body: { endpoint: (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.endpoint } });
    try { await send(); } catch (e) { if (e.code !== 'ended') throw e; await syncPush(); await send(); }
    return (await came) ? 'It arrived on this device. If you did not see or hear it, allow notifications and sound for your browser in the phone’s own settings, and check Do Not Disturb' : 'It was sent, but has not reached this device. Turn off battery saver for your browser, check the connection and try again';
  } catch (e) { return e.message; } finally { clearTimeout(late); navigator.serviceWorker.removeEventListener('message', heard_); }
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
  const o = { body, tag, silent: !document.hidden }; // a sound only when the app is not on the screen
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

/* ---------- pages that load later ---------- */
/* The first visit gets this file only: Matches, the live score and the frame around them. The rest comes in three parts, when it is opened or as soon as the start is done. */
const parts = {}, SHAPE = { account: 'rows', profile: 'rows', rankings: 'rows', people: 'rows', player: 'text', team: 'text', signin: 'text', terms: 'text', privacy: 'text', settings: 'rows' };
const part = (file) => (parts[file] ??= import(`/pages/${file}.js`).then((m) => (parts[file].ready = m), (e) => { delete parts[file]; throw e; }));
/** Stand-ins for the functions of a part: they fetch it once, showing grey shapes, and then call the real one if the person is still on that page. */
function later(file, names) {
  return Object.fromEntries(names.map((name) => [name, (...a) => {
    const m = parts[file]?.ready; if (m) return m[name](...a);
    const tok = S.nav, page = name.endsWith('View') || name.startsWith('mount'); if (page) $('#view').replaceChildren(skel(SHAPE[S.route.name])); if (name === 'renderPanel' && !$('#panel')) return undefined;
    return part(file).then((x) => { if (tok === S.nav) x[name](...a); }, (e) => {
      if (navigator.onLine && e.name === 'SyntaxError' && sessionStorage.getItem('kb_fresh') !== file) { sessionStorage.setItem('kb_fresh', file); return location.reload(); } // a new version went live while this one was open
      if (tok === S.nav && page) $('#view').replaceChildren(errBox('Couldn’t load this page. Check your connection.', () => route(true)));
    });
  }]));
}
const { signInView, accountView, profileView, passwordView, twoFactorView, deleteView, legalView, settingsView, reportView, ticketsView, fixturesView } = later('account', ['signInView', 'accountView', 'profileView', 'passwordView', 'twoFactorView', 'deleteView', 'legalView', 'settingsView', 'reportView', 'ticketsView', 'fixturesView']);
const { seriesListView, seriesView, testView, testSeriesView, realView, rankingsView, peopleView, teamView, playerView, newsView, playView, askView } = later('cricket', ['seriesListView', 'seriesView', 'testView', 'testSeriesView', 'realView', 'rankingsView', 'peopleView', 'teamView', 'playerView', 'newsView', 'playView', 'askView']);
const { mountMatch, mountEvent, mountResult, renderPanel } = later('match', ['mountMatch', 'mountEvent', 'mountResult', 'renderPanel']);
const rest = () => Object.keys({ match: 1, cricket: 1, account: 1 }).reduce((p, f) => p.then(() => part(f)).catch(() => {}), Promise.resolve());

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
  if (['news', 'tickets', 'ask', 'play', 'account', 'profile', 'fixtures', 'report', 'password', 'twofactor', 'delete', 'terms', 'privacy'].includes(a)) return { name: a };
  return { name: 'home' };
}
function route(keepScroll = false) {
  if (!['report', 'account'].includes(S.route.name)) S.cameFrom = route.at; route.at = location.hash; // so a report can say which page it is about
  stopRecap(); recaps.clear(); S.route = parseRoute(); S.nav++; S.editing = false;
  const r = S.route, titles = { home: '', match: ' · Match centre', result: ' · Result', event: ' · Overview and tickets', account: ' · Account', profile: ' · Your details', settings: ' · Settings', fixtures: ' · Fixtures', report: ' · Report a Problem', password: ' · Change password', twofactor: ' · Two-factor sign-in', delete: ' · Delete my account', rankings: ' · Rankings', people: r.kind === 'player' ? ' · Players' : ' · Teams', terms: ' · Terms and Conditions', privacy: ' · Privacy Policy', news: ' · News', tickets: ' · Tickets', ask: ' · Ask AI', play: ' · Play', series: ' · Series', serieslist: ' · Series', tests: ' · Test series', test: ' · Test match', real: ' · Real match', signin: ' · Sign in', team: ' · Team', player: ' · Player' };
  document.title = `Krikbuzz${titles[r.name]}`;
  const top = ['home', 'news', 'play', 'account'].includes(r.name), navOf = { signin: 'account', account: 'account', profile: 'account', settings: 'account', fixtures: 'account', report: 'account', rankings: 'account', people: 'account', password: 'account', twofactor: 'account', delete: 'account', terms: 'account', privacy: 'account', home: 'home', series: 'home', serieslist: 'home', tests: 'home', test: 'home', real: 'home', team: 'home', player: 'home', match: 'home', result: 'home', event: 'home', news: 'news', tickets: 'account', ask: 'account', play: 'play' }[r.name];
  document.querySelectorAll('.tabbar a').forEach((a) => (a.dataset.nav === navOf ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const onMatch = ['match', 'result', 'event'].includes(r.name); document.body.classList.toggle('pg', !onMatch); document.body.dataset.page = r.name; $('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--m-red').trim() || '#d3122e'; $('#barTitle').hidden = r.name === 'home'; setTitle('');
  $('#acct').style.visibility = r.name === 'signin' ? 'hidden' : ''; // that page already has the form
  $('#back').hidden = top; $('#alerts').hidden = r.name !== 'match'; $('#share').hidden = !['match', 'result', 'event', 'team', 'player', 'series'].includes(r.name);
  if (gone(r.name) && r.name !== 'tickets') $('#view').replaceChildren(emptyCard('This part of Krikbuzz is switched off right now.'), h('a', { class: 'btn more', href: '#/' }, 'Back to matches'));
  else if (r.name === 'home') homeView(); else if (r.name === 'match') mountMatch(r.tab); else if (r.name === 'result') mountResult(r.no, r.tab); else if (r.name === 'event') mountEvent(r.no); else if (r.name === 'series') seriesView(r.slug, r.tab, r.key); else if (r.name === 'serieslist') seriesListView(r.year); else if (r.name === 'tests') testSeriesView(r.slug, r.year); else if (r.name === 'test') testView(r.id); else if (r.name === 'real') realView(); else if (r.name === 'rankings') rankingsView(r.side, r.format, r.kind); else if (r.name === 'people') peopleView(r.kind); else if (r.name === 'team') teamView(r.slug); else if (r.name === 'player') playerView(r.who); else if (r.name === 'signin') signInView(); else if (r.name === 'news') newsView(); else if (r.name === 'tickets') ticketsView(); else if (r.name === 'ask') askView(); else if (r.name === 'play') playView(); else if (r.name === 'password') passwordView(); else if (r.name === 'twofactor') twoFactorView(); else if (r.name === 'profile') profileView(); else if (r.name === 'settings') settingsView(r.which); else if (r.name === 'fixtures') fixturesView(); else if (r.name === 'report') reportView(); else if (r.name === 'delete') deleteView(); else if (['terms', 'privacy'].includes(r.name)) legalView(r.name); else accountView();
  if (!keepScroll) { scrollTo(0, 0); $('#main').focus({ preventScroll: true }); turnPage(); }
}
/** A new page comes in from the side it is on: from the right going deeper, from the left going back. Short, and not at all for people who asked for less motion. */
const trail = [], calm = matchMedia('(prefers-reduced-motion:reduce)');
function turnPage() {
  const at = location.hash || '#/', back = trail.at(-2) === at; if (back) trail.pop(); else if (trail.at(-1) !== at) trail.push(at); if (trail.length > 50) trail.shift();
  if (trail.length < 2 && !back) return; if (calm.matches || !$('#view').animate) return;
  turnPage.now?.cancel(); turnPage.now = $('#view').animate([{ opacity: 0, transform: `translateX(${back ? -16 : 16}px)` }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' });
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
paintAuth();
 paintAlerts();
 route();
 loadPhoto();
Promise.all([load(), fetchResults()]).then(connect); // not awaited: the pages that load later need this file to be finished
(window.requestIdleCallback ?? ((f) => setTimeout(f, 1500)))(() => { if (!navigator.connection?.saveData) rest(); }, { timeout: 4000 });
export { h, avatar, teamBy, S, plural, card, subHead, emptyCard, repaint, openAuth, api, MATCH, toast, loadPreds, footNote, skel, go, icon, off, setTitle, applyPrefs, syncPush, placeOf, etaEl, $, waiting, liveNo, signOut, followsMatch, upcomingCard, tr, face, paintNav, slimUser, paintAuth, photoRow, pickPhoto, errBox, loadPhoto, route, alertsOn, setAlerts, testAlert, WORDS, LANG, following, followingP, nowText, yearOf, dayMonth, miniScore, testsOn, resultCard, testCard, testDates, testBadge, testRows, testLine, realSides, teamBox, badgeEl, liveCard, RANKS, formatsOf, loadBoard, renderTabs, tabList, setBadge, renderMatch, selectTab, matchLabel, setBar, setTeams, fetchResults, fitTabs, resultSides, unknownTeam, load, panelKey, MORE, TAB_NAME, loadPrev, sc, gone, recapPlayer, initial, bubble, appendChat, sent, matchNoNow };
