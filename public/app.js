import { SERIES, seriesOf, seriesOfTeam, buildScorecard, creaseOf, TEAMS, battingTeam, fixtureOf, battingFirst, registerToss, registerBattingFirst, FIXTURES, winProbability, winTimeline, keyMoments, wagonShots, pitchMap, projectedScore, partnership, overByOver, inningsFacts, playerOfMatch, statsOf, lineup } from '/shared/game.js';

const MATCH = 'demo';
const TABS = ['live', 'scorecard', 'commentary', 'overview', 'squads', 'predict', 'leaderboard', 'chat', 'ask'];
const PAST_TABS = ['scorecard', 'commentary', 'overview', 'squads'];
const EVENT_TABS = ['overview', 'squads', 'tickets'];
const TAB_NAME = { squads: 'Squads', tickets: 'Tickets', overview: 'Overview', live: 'Live', scorecard: 'Scorecard', commentary: 'Commentary', predict: 'Predict', leaderboard: 'Leaderboard', chat: 'Chat', ask: 'Ask' };
const $ = (s) => document.querySelector(s);
/* The browser keeps only what it needs to show who is signed in. Email and phone stay in memory, fetched when the account page opens. */
function slimUser(u) { return u ? { id: u.id, name: u.name, role: u.role, createdAt: u.createdAt } : null; }
{ const old = localStorage.getItem('kb_user'); if (old && old.includes('"email"')) localStorage.setItem('kb_user', JSON.stringify(slimUser(JSON.parse(old)))); }
const S = { m: null, inn: [], lastSeq: 0, token: localStorage.getItem('kb_token'), user: slimUser(JSON.parse(localStorage.getItem('kb_user') || 'null')),
  route: { name: 'home' }, tab: 'live', nav: 0, filter: 'all', results: null, resErr: false, past: null, acct: null, editing: false,
  chat: [], board: null, preds: [], summary: null, pick: null,
  alerts: localStorage.getItem('kb_alerts') === '1', loading: true, loadErr: null, fresh: 0, conn: 'wait' };
const PREFS = { wk: true, ms: true, start: false, mine: false, sound: false, text: 'normal' };
S.prefs = { ...PREFS, ...JSON.parse(localStorage.getItem('kb_prefs') || '{}') };
S.follow = JSON.parse(localStorage.getItem('kb_follow') || '[]');
function applyPrefs() { document.documentElement.dataset.text = S.prefs.text; }
function setPref(k, v) { S.prefs[k] = v; localStorage.setItem('kb_prefs', JSON.stringify(S.prefs)); applyPrefs(); if (k === 'wk' || k === 'start') syncPush(); }
applyPrefs();

/* ---------- helpers ---------- */
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'class') el.className = v; else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(String(k)));
  return el;
}
const icon = (id) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); const u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', `#i-${id}`); s.append(u); return s; };
async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api${path}`, { method, headers: { 'content-type': 'application/json', ...(S.token ? { authorization: `Bearer ${S.token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error?.message || `Request failed (${res.status})`), { status: res.status, retry: res.headers.get('retry-after') });
  return data;
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 3500); }
const label = (b) => (b.wicket ? ['W', 'w'] : b.extraType === 'wd' ? ['Wd', 'x'] : b.extraType === 'nb' ? [`Nb${b.runs ? '+' + b.runs : ''}`, 'x'] : [String(b.runs), b.runs === 6 ? 'b6' : b.runs === 4 ? 'b4' : '']);
const ballEl = (b) => { const [t, c] = label(b); return h('span', { class: `ball ${c}`, 'aria-label': b.wicket ? 'Wicket' : b.extraType ? `Extra ${t}` : `${t} runs` }, t); };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const learnOrder = (no, toss, firstName) => { if (toss) registerToss(no, toss); else if (firstName) registerBattingFirst(no, firstName); };
const sc = () => (S.m ? buildScorecard(S.inn, S.m.innings, creaseOf(S.inn, S.m.innings)) : null);
const matchLabel = (no) => `${fixtureOf(no).competition} · Match ${no}`;
const liveNo = () => Math.ceil((S.m?.innings ?? 1) / 2);
const teamBy = (name) => TEAMS.find((t) => t.name === name);
const plink = (n) => h('a', { class: 'plink', href: `#/player/${encodeURIComponent(n)}` }, n);
const tlink = (t) => h('a', { class: 'plink', href: `#/team/${t.slug}` }, t.name);
const following = (slug) => S.follow.includes(slug);
const followsMatch = (no) => fixtureOf(no).teams.some((t) => following(t.slug));
const favTag = (no) => (followsMatch(no) ? h('span', { class: 'fav-tag' }, '★ My team') : null);
function toggleFollow(t) {
  S.follow = following(t.slug) ? S.follow.filter((x) => x !== t.slug) : [...S.follow, t.slug];
  localStorage.setItem('kb_follow', JSON.stringify(S.follow)); toast(following(t.slug) ? `Following ${t.name}` : `Unfollowed ${t.name}`);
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
setInterval(refreshEta, 15000);
const initial = (s) => (s || '?').trim()[0].toUpperCase();
const since = (ms) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

/* ---------- shared match-card pieces ---------- */
const teamRow = (team, right, cls = '') => h('div', { class: `team ${cls}`.trim() }, (team.logo ? h('img', { class: 'crest', src: team.logo, alt: '', width: '36', height: '36' }) : h('span', { class: 'crest txt', 'aria-hidden': 'true' }, team.short)), h('span', { class: 'tname' }, team.name), h('span', { class: 'tscore' }, right));
function liveTeams(m, card) {
  const bat = battingTeam(m.innings), t = card.total;
  const no = Math.ceil(m.innings / 2), first = battingFirst(no), order = [first, fixtureOf(no).teams.find((x) => x !== first)];
  return order.map((team) => team.name === bat.name
    ? teamRow(team, [`${t.runs}/${t.wickets}`, h('small', {}, `(${t.overs})`)])
    : teamRow(team, m.target != null ? [String(m.target - 1), h('small', {}, '1st inns')] : [h('small', {}, 'Yet to bat')], 'off'));
}
function liveStatus(m, card) {
  const bat = battingTeam(m.innings), t = card.total, left = Math.max(0, m.oversLimit * 6 - t.legalBalls);
  return m.target != null ? `${bat.name} need ${Math.max(0, m.target - t.runs)} runs from ${plural(left, 'ball')}` : `${bat.name} are batting · Run rate ${Number(t.runRate).toFixed(2)}`;
}
function resultTeams(r) {
  const [a, b] = r.teams, wa = a.runs > b.runs, wb = b.runs > a.runs;
  return [[a, wa ? 'win' : wb ? 'lose' : ''], [b, wb ? 'win' : wa ? 'lose' : '']].map(([t, cls]) => teamRow(teamBy(t.name) ?? { short: t.name.slice(0, 2).toUpperCase(), name: t.name }, [`${t.runs}/${t.wickets}`, h('small', {}, `(${t.overs})`)], cls));
}
const badgeEl = (kind) => h('span', { class: `badge ${kind === 'live' ? (S.conn === 'live' ? 'live' : 'wait') : kind}` }, h('i', { 'aria-hidden': 'true' }), h('span', {}, kind === 'live' ? (S.conn === 'live' ? 'LIVE' : S.conn === 'wait' ? 'Connecting' : 'Reconnecting') : kind === 'done' ? 'RESULT' : 'UPCOMING'));
const venueLine = (no) => { const v = fixtureOf(no).venue; return h('p', { class: 'venue-line' }, `${v.name}, ${v.city}`); };

/* ---------- home ---------- */
const secHead = (t, note) => h('h2', { class: 'sec-h' }, t, note ? h('small', {}, note) : null);

function liveCard() {
  const m = S.m, c = sc();
  return h('article', { class: 'mcard' },
    h('a', { class: 'mcard-body', href: '#/match/live', 'aria-label': `${matchLabel(liveNo())}, live. Open match` },
      h('div', { class: 'match-meta' }, badgeEl('live'), h('span', { class: 'meta-line' }, `${matchLabel(liveNo())} · ${m.innings % 2 ? '1st' : '2nd'} inns`), favTag(liveNo())),
      h('div', { class: 'teams' }, liveTeams(m, c)), venueLine(liveNo()), h('p', { class: 'status-line' }, liveStatus(m, c)), overStrip() ?? (m.toss ? h('p', { class: 'toss-line' }, m.toss.text) : null)));
}
function resultCard(r) {
  return h('article', { class: 'mcard' },
    h('a', { class: 'mcard-body', href: `#/result/${r.matchNo}/scorecard`, 'aria-label': `${matchLabel(r.matchNo)}, ${r.result}. Open scorecard` },
      h('div', { class: 'match-meta' }, badgeEl('done'), h('span', { class: 'meta-line' }, matchLabel(r.matchNo)), favTag(r.matchNo)),
      h('div', { class: 'teams' }, resultTeams(r)), venueLine(r.matchNo), h('p', { class: 'status-line result' }, r.result)));
}
function upcomingCard(no) {
  const [a, b] = fixtureOf(no).teams; // who bats first is decided by the toss, so it is not shown yet
  return h('article', { class: 'mcard' }, h('a', { class: 'mcard-body', href: `#/event/${no}`, 'aria-label': `${matchLabel(no)}, upcoming. Open overview and tickets` },
    h('div', { class: 'match-meta' }, badgeEl('soon'), h('span', { class: 'meta-line' }, matchLabel(no)), favTag(no)),
    h('div', { class: 'teams' }, teamRow(a, []), teamRow(b, [])), venueLine(no), h('p', { class: 'eta-line' }, etaEl(no))));
}
const skel = () => h('div', { 'aria-busy': 'true', 'aria-label': 'Loading' }, h('div', { class: 'skeleton', style: 'height:160px' }), h('div', { class: 'skeleton', style: 'height:160px' }));
const errBox = (msg, retry) => h('div', { class: 'error', role: 'alert' }, msg, ' ', h('button', { class: 'btn', style: 'margin-left:8px', onclick: retry }, 'Try again'));

const upcomingNos = () => { const nos = [1, 2, 3, 4, 5, 6].map((k) => liveNo() + k), fav = nos.filter(followsMatch); return [...fav, ...nos.filter((n) => !followsMatch(n))].slice(0, Math.max(3, fav.length)); };
function homeView() {
  const v = $('#view'), f = S.filter;
  const chips = h('div', { class: 'chips-row', role: 'group', 'aria-label': 'Filter matches' }, [['all', 'All'], ['live', 'Live'], ['results', 'Results'], ['upcoming', 'Upcoming']].map(([k, t]) =>
    h('button', { class: 'fchip', type: 'button', 'aria-pressed': f === k, onclick: () => { S.filter = k; homeView(); } }, t)));
  v.replaceChildren(h('div', { class: 'home' }, chips, h('p', { class: 'sim-note' }, 'Every match here is simulated for this demo. Teams and results are not real fixtures.'), h('div', { id: 'homeBody' })));
  renderHomeBody();
}
/* the welcome screen shows the match in progress, so the first thing a fan sees is cricket */
function paintWelcome() {
  const box = $('#wLive'); if (!box || !S.m) return;
  const c = sc();
  box.hidden = false;
  box.replaceChildren(h('div', { class: 'match-meta' }, h('span', { class: 'badge live' }, h('i', { 'aria-hidden': 'true' }), h('span', {}, 'LIVE')), h('span', { class: 'meta-line' }, matchLabel(liveNo()))),
    h('div', { class: 'teams' }, liveTeams(S.m, c)), h('p', { class: 'status-line' }, liveStatus(S.m, c)));
}
function renderHomeLive() { paintWelcome(); const s = $('#liveSlot'); if (s) s.replaceChildren(S.m ? liveCard() : S.loadErr ? errBox(`Couldn't load the live match: ${S.loadErr}`, load) : skel()); }
function renderHomeBody() {
  const body = $('#homeBody'); if (!body) return;
  const f = S.filter, parts = [];
  if (f === 'all' || f === 'live') parts.push(secHead('Live now'), h('div', { id: 'liveSlot' }));
  if (f === 'all') parts.push(secHead('Series'), h('div', { class: 'series-row' }, SERIES.map((x) => h('a', { class: 'series-chip', href: `#/series/${x.slug}` }, x.name))));
  if (f === 'all' || f === 'results') {
    const all = S.results ?? [], list = f === 'all' ? all.slice(0, 5) : all.slice(0, 20);
    parts.push(secHead('Results', all.length ? `${all.length} played` : null),
      S.resErr && !S.results?.length ? errBox('Couldn’t load results.', fetchResults) : S.results === null ? skel()
      : list.length ? list.map(resultCard) : h('div', { class: 'card' }, h('div', { class: 'empty' }, 'No finished matches yet. The first result appears when the live match ends.')),
      f === 'all' && all.length > 5 ? h('button', { class: 'btn more', type: 'button', onclick: () => { S.filter = 'results'; homeView(); } }, `See all ${all.length} results`) : null);
  }
  if (f === 'all' || f === 'upcoming') parts.push(secHead('Upcoming'), S.m ? upcomingNos().map(upcomingCard) : skel());
  body.replaceChildren(...parts.flat().filter(Boolean));
  renderHomeLive();
}
async function fetchResults() {
  try { S.results = (await api(`/matches/${MATCH}/results`)).results; S.results.forEach((r) => learnOrder(r.matchNo, r.toss, r.teams[0].name)); S.resErr = false; } catch { S.resErr = true; if (!S.results) S.results = []; }
  renderHomeBody();
}

/* ---------- match view (live) ---------- */
function mountMatch(tab) {
  $('#view').replaceChildren(document.querySelector('#matchTpl').content.cloneNode(true));
  renderTabs(TABS); setBadge(); renderMatch(); selectTab(tab, { push: false });
}
function renderTabs(list) {
  const box = $('#tabs'); box.replaceChildren(...list.map((t) => h('button', { role: 'tab', id: `t-${t}`, 'aria-controls': 'panel', 'aria-selected': 'false', tabindex: '-1', 'data-tab': t, onclick: () => go(t) }, TAB_NAME[t])));
  box.onkeydown = (e) => {
    const i = list.indexOf(S.tab); let n = null;
    if (e.key === 'ArrowRight') n = (i + 1) % list.length; else if (e.key === 'ArrowLeft') n = (i + list.length - 1) % list.length; else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = list.length - 1;
    if (n != null) { e.preventDefault(); selectTab(list[n], { focus: true }); }
  };
}
function renderMatch() {
  renderHomeLive(); paintMini();
  const wrap = $('#teams'), m = S.m; if (!wrap || S.route.name !== 'match' || !m) return;
  const card = sc(), bat = battingTeam(m.innings), t = card.total;
  $('#matchTitle').textContent = `${matchLabel(liveNo())} · ${m.innings % 2 ? '1st' : '2nd'} innings`;
  wrap.replaceChildren(...liveTeams(m, card)); $('#status').textContent = liveStatus(m, card); $('#toss').textContent = m.toss?.text ?? '';
  $('#srLive').textContent = `${bat.name} ${t.runs} for ${t.wickets}, ${t.overs} overs`;
}
function setBadge() {
  const b = $('#liveBadge'); if (b && S.route.name === 'match') { b.className = `badge ${S.conn === 'live' ? 'live' : 'wait'}`; b.lastElementChild.textContent = S.conn === 'live' ? 'LIVE' : S.conn === 'wait' ? 'Connecting' : 'Reconnecting'; }
  renderHomeLive(); paintMini();
}

/* ---------- upcoming match page, overview, tickets ---------- */
function mountEvent(no) {
  $('#view').replaceChildren(document.querySelector('#matchTpl').content.cloneNode(true));
  const [a, b] = fixtureOf(no).teams, badge = $('#liveBadge'); badge.className = 'badge soon'; badge.lastElementChild.textContent = 'UPCOMING';
  $('#matchTitle').textContent = matchLabel(no); $('#teams').replaceChildren(teamRow(a, []), teamRow(b, [])); $('#status').replaceChildren(etaEl(no));
  renderTabs(EVENT_TABS); selectTab(S.route.tab, { push: false });
}
const money = (n) => `$${n.toLocaleString('en-US')}`;
const num = (n) => n.toLocaleString('en-US');
const st = (v, k) => h('div', { class: 'tile' }, h('b', {}, v), h('span', {}, k));
const rec = (label, big, sub) => h('div', { class: 'rec' }, h('small', {}, label), h('b', {}, big), h('span', {}, sub));
const tot = (r) => [String(r.runs), h('i', {}, `/${r.wickets}`)];
const crest = (name, size = 24) => { const t = teamBy(name); return t ? h('img', { src: t.logo, alt: '', width: size, height: size }) : null; };
function venueCard(ev, vr) {
  const v = ev.venue;
  return h('section', { class: 'card venue-card' }, h('img', { class: 'venue-img', src: '/stadium.svg', alt: '' }), h('div', { class: 'venue-body' },
    h('h2', { class: 'venue-name' }, v.name), h('p', { class: 'venue-place' }, icon('pin'), `${v.city}, ${v.country}`),
    h('div', { class: 'tiles' }, st(num(v.capacity), 'Capacity'), st(v.pitch, 'Pitch'), st(String(vr.matches), 'Matches played here'), st(String(vr.records.averageFirstInnings), 'Average first innings'))));
}
function recordsCard(vr) {
  const r = vr.records, line = (x) => `${x.team} v ${x.against}, ${x.season}`;
  return card('Ground records', h('div', { class: 'recs' },
    rec('Highest total', tot(r.highestTotal), line(r.highestTotal)),
    rec('Lowest total', tot(r.lowestTotal), line(r.lowestTotal)),
    rec('Highest chase', tot(r.highestChase), `${r.highestChase.team} chased ${r.highestChase.target - 1}, ${r.highestChase.season}`),
    rec('Lowest chase', tot(r.lowestChase), `${r.lowestChase.team} chased ${r.lowestChase.target - 1}, ${r.lowestChase.season}`),
    rec('Lowest total defended', tot(r.lowestDefended), `${r.lowestDefended.team} won by ${plural(r.lowestDefended.margin, 'run')}, ${r.lowestDefended.season}`)));
}
function splitCard(vr) {
  const n = vr.matches, w = (k) => `${(k / n) * 100}%`;
  return card('Batting first or chasing', h('div', {}, h('div', { class: 'split', role: 'img', 'aria-label': `Batting first won ${vr.batFirstWins}, chasing won ${vr.chaseWins}, tied ${vr.ties}` },
    h('i', { class: 'a', style: `width:${w(vr.batFirstWins)}` }), h('i', { class: 'b', style: `width:${w(vr.chaseWins)}` }), vr.ties ? h('i', { class: 'c', style: `width:${w(vr.ties)}` }) : null),
    h('div', { class: 'split-l' }, h('span', {}, 'Batting first won ', h('b', {}, vr.batFirstWins)), h('span', {}, 'Chasing won ', h('b', {}, vr.chaseWins))), h('p', { class: 'fine' }, `From ${vr.matches} matches at this ground.`)));
}
function performersCard(vr) {
  let i = 0; const body = h('div'), btns = vr.performers.map((t, k) => h('button', { type: 'button', class: 'seg-b', 'aria-pressed': String(k === 0), onclick: () => { i = k; draw(); } }, h('img', { src: t.logo, alt: '', width: 24, height: 24 }), t.short));
  function draw() {
    btns.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    const t = vr.performers[i];
    body.replaceChildren(h('div', { class: 'prow-h' }, 'BEST BATTERS AT THIS GROUND'),
      ...(t.batters.length ? t.batters.map((b, k) => h('div', { class: 'prow' }, h('i', {}, k + 1), h('div', {}, h('b', {}, plink(b.name)), h('small', {}, `Best ${b.best} · strike rate ${b.strikeRate.toFixed(1)} · ${plural(b.innings, 'inning')}`)), h('strong', {}, b.runs, h('small', {}, 'runs')))) : [h('p', { class: 'fine' }, `${t.team} have not batted here yet.`)]),
      h('div', { class: 'prow-h' }, 'BEST BOWLERS AT THIS GROUND'),
      ...(t.bowlers.length ? t.bowlers.map((b, k) => h('div', { class: 'prow' }, h('i', {}, k + 1), h('div', {}, h('b', {}, plink(b.name)), h('small', {}, `Economy ${b.economy.toFixed(2)} · ${b.runs} runs · ${plural(b.innings, 'inning')}`)), h('strong', {}, b.wickets, h('small', {}, 'wkts')))) : [h('p', { class: 'fine' }, `${t.team} have not bowled here yet.`)]));
  }
  draw();
  return card('Best performers here', h('div', {}, h('div', { class: 'seg', role: 'group', 'aria-label': 'Team' }, btns), body));
}
function historyCard(vr) {
  return card('Previous matches here', h('div', {}, h('div', { class: 'hist' }, vr.recent.map((m) => h('div', { class: 'hist-r' },
    h('div', { class: 'hist-t' }, h('span', {}, `${vr.overs}-over match`), h('span', {}, `Season ${m.season}`)),
    ...m.teams.map((t) => h('div', { class: 'hist-s' }, h('span', {}, crest(t.name, 20), t.name), h('span', {}, `${t.runs}/${t.wickets}`))),
    h('div', { class: 'hist-w' }, m.result)))),
  h('p', { class: 'fine' }, 'Simulated history: every ground, team and player in this demo is fictional.')));
}
function squadsPanel(p, no) {
  const teams = fixtureOf(no).teams; let i = 0; const body = h('div'), btns = teams.map((t, k) => h('button', { type: 'button', class: 'seg-b', 'aria-pressed': String(k === 0), onclick: () => { i = k; draw(); } }, h('img', { src: t.logo, alt: '', width: 24, height: 24 }), t.short));
  function draw() {
    btns.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    const t = teams[i];
    body.replaceChildren(h('div', { class: 'prow-h' }, 'PLAYING XI'), ...lineup(t).map((x, k) => h('div', { class: 'prow' }, h('i', {}, k + 1), h('div', {}, h('b', {}, plink(x.name)), h('small', {}, [x.role, x.captain ? 'Captain' : null, x.keeper ? 'Wicketkeeper' : null].filter(Boolean).join(' · '))), h('a', { class: 'link', href: `#/player/${encodeURIComponent(x.name)}`, 'aria-label': `${x.name} profile` }, '›'))),
      h('p', { class: 'fine', style: 'padding-top:12px' }, h('a', { class: 'link', href: `#/team/${t.slug}` }, `${t.name} team page`)));
  }
  draw(); p.append(card('Squads', h('div', {}, h('div', { class: 'seg', role: 'group', 'aria-label': 'Team' }, btns), body)));
}
function h2hCard(vr) {
  const h2 = vr.headToHead, [x, y] = h2.wins, w = (n) => `${(n / h2.played) * 100}%`;
  return card('Head to head', h('div', {}, h('div', { class: 'split', role: 'img', 'aria-label': `${x.name} won ${x.n}, ${y.name} won ${y.n}, tied ${h2.ties}` }, h('i', { class: 'a', style: `width:${w(x.n)}` }), h('i', { class: 'b', style: `width:${w(y.n)}` }), h2.ties ? h('i', { class: 'c', style: `width:${w(h2.ties)}` }) : null),
    h('div', { class: 'split-l' }, h('span', {}, x.name, ' ', h('b', {}, x.n)), h('span', {}, y.name, ' ', h('b', {}, y.n))),
    h('div', { class: 'hist' }, h2.last.map((m) => h('div', { class: 'hist-r' }, h('div', { class: 'hist-t' }, h('span', {}, `Season ${m.season}`)), h('div', { class: 'hist-w' }, m.result)))),
    h('p', { class: 'fine' }, `Last ${h2.played} meetings, simulated.`)));
}
async function overviewPanel(p, no) {
  const tok = S.nav, tab = S.tab, still = () => tok === S.nav && S.tab === tab && $('#panel') === p;
  p.append(skel());
  let ev, vr; try { [ev, vr] = await Promise.all([api(`/matches/${MATCH}/events/${no}`), api(`/matches/${MATCH}/events/${no}/venue`)]); } catch (e) { if (still()) p.replaceChildren(errBox(`Couldn't load the overview: ${e.message}`, () => { p.replaceChildren(); overviewPanel(p, no); })); return; }
  if (!still()) return;
  const row = (k, val) => h('div', { class: 'row' }, h('dt', {}, k), h('dd', {}, val)), state = { completed: 'Finished', live: 'Live now', upcoming: 'Upcoming' }[ev.status];
  p.replaceChildren(venueCard(ev, vr), recordsCard(vr), splitCard(vr), performersCard(vr), h2hCard(vr), historyCard(vr),
    card('Match info', h('dl', { class: 'rows' }, row('Series', h('a', { class: 'link', href: `#/series/${seriesOf(ev.matchNo).slug}` }, seriesOf(ev.matchNo).name)), row('Match', `Match ${ev.matchNo}`), row('Status', state), row('Toss', ev.toss ? ev.toss.text : 'At the start of the match'), row('Format', `${vr.overs} overs a side`))));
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
    h('span', {}, h('b', {}, s.name), h('span', { style: 'display:block' }, full ? 'Sold out' : `${s.available.toLocaleString('en-US')} seats left`)), h('b', {}, money(s.price))); });
  const book = h('button', { class: 'btn primary block', type: 'button', onclick: async () => {
    if (!S.user) return openAuth();
    if (!cur()) return; book.disabled = true; msg.textContent = '';
    try { const { ticket } = await api(`/matches/${MATCH}/events/${no}/tickets`, { method: 'POST', body: { stand, qty } }); S.tickets = null; ticketDone(p, ticket); }
    catch (e) { msg.textContent = e.message; book.disabled = false; if (/seats/i.test(e.message)) ticketsPanel(p, no); }
  } }, S.user ? 'Book tickets' : 'Sign in to book');
  upd();
  return card('Book tickets', h('div', { class: 'card-b' }, h('p', { class: 'p-lead' }, 'Pick a stand and how many seats. This is a demo booking: no payment is taken and you get a reference.'),
    h('div', { class: 'opts', role: 'radiogroup', 'aria-label': 'Stand' }, opts),
    h('div', { class: 'tk-row' }, h('span', {}, 'Tickets'), h('div', { class: 'stepper' }, h('button', { type: 'button', class: 'btn', 'aria-label': 'Fewer tickets', onclick: () => step(-1) }, '−'), qtyEl, h('button', { type: 'button', class: 'btn', 'aria-label': 'More tickets', onclick: () => step(1) }, '+'))),
    h('div', { class: 'tk-row' }, h('span', {}, 'Total'), total), book, msg));
}
function ticketDone(p, t) {
  p.replaceChildren(card('You are booked', h('div', { class: 'card-b tk-done' }, h('div', { class: 'tk-ref' }, t.ref), h('p', { class: 'p-lead' }, `${t.qty} × ${t.standName} · ${money(t.total)}`),
    h('p', {}, h('b', {}, t.teams.join(' v ')), h('br'), `${t.venue.name}, ${t.venue.city}`), h('p', { class: 'p-lead' }, 'Demo booking: no payment was taken and the ticket is not valid at a real ground.'),
    h('div', { class: 'acc-actions', style: 'padding:0' }, h('a', { class: 'btn primary', href: '#/account' }, 'See my tickets'), h('a', { class: 'btn', href: '#/' }, 'Back to matches')))));
}

/* ---------- past match view ---------- */
async function mountResult(no, tab) {
  const tok = S.nav; S.past = null;
  $('#view').replaceChildren(document.querySelector('#matchTpl').content.cloneNode(true));
  const badge = $('#liveBadge'); badge.className = 'badge done'; badge.lastElementChild.textContent = 'RESULT';
  $('#matchTitle').textContent = matchLabel(no); renderTabs(PAST_TABS); selectTab(tab, { push: false });
  if (!S.results) await fetchResults();
  if (tok !== S.nav) return;
  const r = S.results?.find((x) => x.matchNo === no);
  if (!r) { $('#teams').replaceChildren(); $('#status').textContent = ''; $('#panel').replaceChildren(h('div', { class: 'card' }, h('div', { class: 'empty' }, 'This match is no longer available. ', h('a', { href: '#/', class: 'link' }, 'Back to matches')))); return; }
  $('#teams').replaceChildren(...resultTeams(r)); $('#status').textContent = r.result; $('#status').classList.add('result'); $('#toss').textContent = r.toss?.text ?? '';
  try {
    const [from, to] = r.range, balls = (await api(`/matches/${MATCH}/balls?since=${from - 1}&limit=${to - from + 1}`)).balls;
    if (tok !== S.nav) return;
    const inns = [no * 2 - 1, no * 2].map((i) => balls.filter((b) => b.innings === i));
    S.past = { no, r, balls: inns, cards: inns.map((b, i) => buildScorecard(b, no * 2 - 1 + i, creaseOf(b, no * 2 - 1 + i))), sel: 0 };
  } catch (e) { if (tok === S.nav) { $('#panel').replaceChildren(errBox(`Couldn't load this match: ${e.message}`, () => mountResult(no, S.tab))); } return; }
  renderPanel();
}
function inningsSwitch(p) {
  const { r, sel } = S.past;
  p.append(h('div', { class: 'innsw', role: 'group', 'aria-label': 'Innings' }, r.teams.map((t, i) => h('button', { class: 'fchip', type: 'button', 'aria-pressed': sel === i, onclick: () => { S.past.sel = i; renderPanel(); } }, `${t.name} innings`))));
}

/* ---------- data flow (live match) ---------- */
function onBall(b) {
  if (b.seq <= S.lastSeq) return;
  const no = Math.ceil(b.innings / 2); // a ball always says who batted, which pins down the batting order even if the toss message was missed
  if (battingTeam(b.innings).name !== b.battingTeam) registerBattingFirst(no, b.innings % 2 ? b.battingTeam : fixtureOf(no).teams.find((t) => t.name !== b.battingTeam).name);
  const gap = b.seq > S.lastSeq + 1 && S.lastSeq > 0;
  S.lastSeq = b.seq; S.fresh = b.seq;
  const m = S.m;
  if (m) {
    if (b.innings > m.innings) { if (b.innings % 2 === 1) fetchResults(); m.innings = b.innings; m.matchNo = no; m.toss = null; m.target = b.target; S.inn = []; S.summary = null; S.pick = null; refreshMatch(); }
    if (b.innings === m.innings && !S.inn.some((x) => x.seq === b.seq)) S.inn.push(b);
    S.inn.sort((a, c) => a.seq - c.seq);
    m.score = b.score; if (m.nextOver != null && m.nextOver <= b.over) m.nextOver = b.over + 1 < m.oversLimit ? b.over + 1 : null;
    if (b.score.legalBalls >= m.oversLimit * 6 || b.score.wickets >= 10 || (b.target != null && b.score.runs >= b.target)) setTimeout(refreshMatch, 400 + Math.random() * 1200);
  }
  renderMatch(); if (S.route.name === 'match') keepChat(); else if (S.route.name === 'play') playView();
  ballEvents(b);
  if (gap) catchUp();
}
async function catchUp() { try { (await api(`/matches/${MATCH}/balls?since=${S.lastSeq}`)).balls.forEach(onBall); } catch {} }
async function refreshMatch() {
  try { const keep = S.m?.innings; S.m = await api(`/matches/${MATCH}`); learnOrder(S.m.matchNo, S.m.toss, S.m.battingFirst); if (keep && keep !== S.m.innings) S.inn = S.inn.filter((b) => b.innings === S.m.innings); renderMatch(); if (S.route.name === 'match') keepChat(); } catch (e) { if (!S.m) S.loadErr = e.message; }
}
async function load() {
  S.loading = true; S.loadErr = null;
  try {
    S.m = await api(`/matches/${MATCH}`); learnOrder(S.m.matchNo, S.m.toss, S.m.battingFirst);
    const r = await api(`/matches/${MATCH}/balls?since=${S.m.inningsStartSeq - 1}`);
    S.inn = r.balls.filter((b) => b.innings === S.m.innings); S.lastSeq = r.lastSeq;
  } catch (e) { S.loadErr = e.message; }
  S.loading = false; S.fresh = 0;
  const err = $('#scoreErr'); if (err) { err.textContent = S.loadErr ? `Couldn't load the match: ${S.loadErr}` : ''; err.hidden = !S.loadErr; }
  renderHomeBody(); renderMatch(); refreshEta(); if (S.route.name === 'match') keepChat(); else if (['tickets', 'ask', 'play'].includes(S.route.name)) route(true);
}

/* ---------- websocket with gapless reconnect ---------- */
let ws, retry = 0, timer;
function connect() {
  clearTimeout(timer); if (ws && ws.readyState <= 1) return;
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?matchId=${MATCH}&since=${S.lastSeq}`); // server replays everything after lastSeq first
  S.conn = 'wait'; setBadge();
  ws.onopen = () => { retry = 0; S.conn = 'live'; setBadge(); };
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.type === 'ball') onBall(m);
    else if (m.type === 'commentary') { const b = S.inn.find((x) => x.seq === m.seq); if (b) { b.commentary = m.text; S.fresh = 0; if (S.route.name === 'match') keepChat(); } }
    else if (m.type === 'toss') { registerToss(m.matchNo, { winner: m.winner, decision: m.decision }); if (S.prefs.start && (!S.prefs.mine || !S.follow.length || followsMatch(m.matchNo))) alertUser('Match starting', `${fixtureOf(m.matchNo).teams.map((t) => t.name).join(' v ')}`, `s${m.matchNo}`); if (S.m && S.m.matchNo === m.matchNo) { S.m.toss = m; S.m.battingFirst = battingFirst(m.matchNo).name; renderMatch(); } }
    else if (m.type === 'chat') { if (!S.chat.some((c) => c.id === m.id)) { S.chat.push(m); if (S.route.name === 'match' && S.tab === 'chat') appendChat(m); } }
    else if (m.type === 'leaderboard') { S.board = m.entries; if (S.user) loadPreds(); repaint('leaderboard'); }
    else if (m.type === 'summary') { S.summary = m; if (S.route.name === 'match' && S.tab === 'scorecard') renderPanel(); }
  };
  ws.onclose = () => { S.conn = 'bad'; setBadge(); timer = setTimeout(connect, Math.min(8000, 500 * 2 ** retry++) + Math.random() * 300); };
  ws.onerror = () => ws.close();
}
addEventListener('online', () => { retry = 0; connect(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && (!ws || ws.readyState > 1)) connect(); });

/* ---------- tabs ---------- */
const tabList = () => (S.route.name === 'result' ? PAST_TABS : S.route.name === 'event' ? EVENT_TABS : TABS);
function selectTab(t, { focus = false, push = true } = {}) {
  if (!tabList().includes(t)) t = tabList()[0];
  S.tab = t;
  if (push && S.route.name !== 'event') history.replaceState(null, '', S.route.name === 'result' ? `#/result/${S.route.no}/${t}` : `#/match/${t}`);
  document.querySelectorAll('[role=tab]').forEach((b) => { const on = b.dataset.tab === t; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; if (on) { b.scrollIntoView({ inline: 'center', block: 'nearest' }); if (focus) b.focus(); } }); setTimeout(tabFade, 350);
  $('#panel')?.setAttribute('aria-labelledby', `t-${t}`);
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
/** Live updates (a new ball, new commentary) must not rebuild the chat tab: it would wipe what the fan is typing. Chat adds its own messages. */
function keepChat() { if (S.route.name === 'match' && S.tab === 'chat' && $('#chatList')) return; renderPanel(); }
function renderPanel() {
  const p = $('#panel'); if (!p) return; p.replaceChildren();
  if (S.route.name === 'event') return S.tab === 'tickets' ? ticketsPanel(p, S.route.no) : S.tab === 'squads' ? squadsPanel(p, S.route.no) : overviewPanel(p, S.route.no);
  if (S.route.name === 'result') {
    if (S.tab === 'overview') return overviewPanel(p, S.route.no);
    if (S.tab === 'squads') return squadsPanel(p, S.route.no);
    if (!S.past) return p.append(skel());
    if (S.tab === 'scorecard') resultSummary(p); inningsSwitch(p);
    if (S.tab === 'commentary') return commentaryList(p, S.past.balls[S.past.sel]);
    scorecardCards(p, S.past.cards[S.past.sel], false); return p.append(factsCard(S.past.balls[S.past.sel], S.m?.oversLimit ?? 5), ...trackCards(S.past.balls[S.past.sel]));
  }
  if (S.loading) return p.append(h('div', { 'aria-busy': 'true', 'aria-label': 'Loading' }, h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' })));
  if (S.loadErr && !S.m) return p.append(errBox(`Couldn't load the match: ${S.loadErr}`, async () => { await load(); }));
  ({ overview: (q) => overviewPanel(q, liveNo()), squads: (q) => squadsPanel(q, liveNo()), live: livePanel, scorecard: scorecardPanel, commentary: (q) => commentaryList(q, S.inn), predict: predictPanel, leaderboard: boardPanel, chat: chatPanel, ask: askPanel })[S.tab](p);
}
const card = (title, body, link) => h('section', { class: 'card' }, title ? h('div', { class: 'card-h' }, h('span', {}, title), link) : null, body);
const th = (...c) => h('tr', {}, c.map((x) => h('th', {}, x)));

function commentaryRow(b) {
  return h('article', { class: `c-row${b.seq === S.fresh ? ' fresh' : ''}` }, h('div', { class: 'c-ball' }, `${b.over}.${b.ball}`, ballEl(b)),
    h('p', { class: 'c-text' }, b.commentary, h('small', {}, `${b.bowler} to ${b.batter}`)));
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
async function liveStory(p) {
  const m = S.m, no = liveNo(), key = `${no}`, slot = h('div'); p.append(slot);
  if (S.prevInn?.key !== key) {
    try { const from = Math.max(0, m.inningsStartSeq - 1 - 120); const bl = (await api(`/matches/${MATCH}/balls?since=${from}&limit=240`)).balls; S.prevInn = { key, balls: bl.filter((b) => b.innings === m.innings - 1) }; } catch { return; }
  }
  if (!S.prevInn.balls.length || !slot.isConnected) return;
  slot.replaceWith(matchStory(S.prevInn.balls, S.inn, fixtureOf(no).teams.slice().sort((x) => (x.name === battingFirst(no).name ? -1 : 1)), m.oversLimit, true));
}
function chartCards(p) {
  const m = S.m, balls = S.inn; if (!balls.length) return;
  const pt = partnership(balls), ov = overByOver(balls), max = Math.max(8, ...ov.map((o) => o.runs));
  p.append(card('Partnership', h('div', { class: 'card-b' }, h('p', { class: 'part-big' }, `${pt.runs} `, h('small', {}, `runs off ${plural(pt.balls, 'ball')}`)),
    pt.batters.length ? h('div', { class: 'part-who' }, pt.batters.map((b) => h('span', {}, plink(b.name), ` ${b.runs} (${b.balls})`))) : null)));
  const cols = Array.from({ length: m.oversLimit }, (_, i) => { const o = ov.find((x) => x.over === i); return h('div', { class: `bar-col${o ? '' : ' empty'}` }, h('b', {}, o ? o.runs : ''), h('i', { style: `height:${o ? Math.max(6, (o.runs / max) * 100) : 4}%` }), o && o.wickets ? h('em', { 'aria-label': plural(o.wickets, 'wicket') }, 'W'.repeat(Math.min(o.wickets, 3))) : h('em'), h('span', {}, `${i + 1}`)); });
  p.append(card('Runs per over', h('div', { class: 'card-b' }, h('div', { class: 'bars', role: 'img', 'aria-label': `Runs per over: ${ov.map((o) => o.runs).join(', ')}` }, cols))));
}
const thisOver = () => { const last = S.inn.at(-1); return { last, balls: last ? S.inn.filter((b) => b.over === last.over) : [] }; };
/* the current over as small chips, for the home card */
function overStrip() {
  const { last, balls } = thisOver(); if (!last) return null;
  return h('div', { class: 'over-strip' }, h('span', {}, `Over ${last.over + 1}`), h('div', { class: 'balls' }, balls.map(ballEl)));
}
function overCard(p) {
  const { last: lastBall, balls: over } = thisOver();
  const slots = Array.from({ length: lastBall ? Math.max(0, 6 - over.filter((b) => b.legal).length) : 6 }, () => h('span', { class: 'ball slot', 'aria-hidden': 'true' }, '·'));
  p.append(card(lastBall ? `Over ${lastBall.over + 1}` : 'This over', h('div', { class: 'card-b' }, h('div', { class: 'balls' }, over.map(ballEl), slots), lastBall ? h('p', { class: 'over-total' }, `${plural(over.reduce((a, b) => a + b.total, 0), 'run')} in this over`) : null)));
}
function livePanel(p) {
  const c = sc();
  overCard(p);
  const crease = c.batting.filter((b) => b.atCrease);
  p.append(card(null, h('table', {}, h('thead', {}, th('Batter', 'R', 'B', '4s', '6s', 'SR')), h('tbody', {}, crease.length ? crease.map((b) => h('tr', {}, h('td', { class: 'name' }, plink(b.name), b.onStrike ? ' *' : ''), h('td', { class: 'strong' }, b.runs), h('td', {}, b.balls), h('td', {}, b.fours), h('td', {}, b.sixes), h('td', {}, b.strikeRate.toFixed(2)))) : h('tr', {}, h('td', { colspan: 6, class: 'empty' }, 'Waiting for the innings to start'))))));

  const lastBall = S.inn.at(-1), names = [];
  for (const b of [...S.inn].reverse()) { if (!names.includes(b.bowler)) names.push(b.bowler); if (names.length === 2) break; }
  p.append(card(null, h('table', {}, h('thead', {}, th('Bowler', 'O', 'R', 'W', 'Econ')), h('tbody', {}, names.length ? names.map((n) => { const x = c.bowling.find((y) => y.name === n); return h('tr', {}, h('td', { class: 'name' }, plink(n), n === lastBall.bowler ? ' *' : ''), h('td', {}, x.overs), h('td', {}, x.runs), h('td', { class: 'strong' }, x.wickets), h('td', {}, x.economy.toFixed(2))); }) : h('tr', {}, h('td', { colspan: 5, class: 'empty' }, 'No balls bowled yet'))))));

  insightCards(p, c);
  chartCards(p);
  if (S.m.innings % 2 === 0) liveStory(p);
  const recent = [...S.inn].reverse().slice(0, 5);
  p.append(card('Latest commentary', recent.length ? h('div', {}, recent.map(commentaryRow)) : h('div', { class: 'empty' }, 'Commentary appears with the first ball.'), h('button', { class: 'link', onclick: () => go('commentary') }, 'Full commentary')));
}

/* ---------- wagon wheel and pitch map (simulated direction, line and length) ---------- */
const svgBox = (cls, label, inner, vb) => { const d = h('div', { class: cls }); d.innerHTML = `<svg viewBox="${vb}" role="img" aria-label="${label}">${inner}</svg>`; return d; };
function wagonCard(balls) {
  const names = [...new Set(balls.map((b) => b.batter))]; let who = null;
  const wrap = h('div'), sel = h('select', { class: 'sel', 'aria-label': 'Batter', onchange: (e) => { who = e.target.value || null; draw(); } }, h('option', { value: '' }, 'All batters'), names.map((n) => h('option', { value: n }, n)));
  const col = (r) => (r >= 6 ? '#f4b740' : r === 4 ? '#ee1d3a' : r === 3 ? '#9aa3c7' : '#5f78d6');
  function draw() {
    const shots = wagonShots(balls, who), runs = shots.reduce((n, x) => n + x.runs, 0);
    const lines = shots.map((x) => { const a = (x.angle * Math.PI) / 180, d = Math.min(x.dist, 1.15) * 96; return `<line x1="0" y1="0" x2="${(Math.sin(a) * d).toFixed(1)}" y2="${(-Math.cos(a) * d).toFixed(1)}" stroke="${col(x.runs)}" stroke-width="${x.runs >= 4 ? 2 : 1.2}" stroke-linecap="round" opacity=".9"/>`; }).join('');
    const f = `<circle r="100" class="wf-rope"/><circle r="58" class="wf-ring"/><rect x="-4" y="-14" width="8" height="28" rx="2" class="wf-pitch"/>`;
    wrap.replaceChildren(svgBox('wagon', `Wagon wheel: ${shots.length} scoring shots for ${runs} runs`, f + lines, '-108 -108 216 216'),
      h('div', { class: 'legend' }, [['#ee1d3a', 'Four'], ['#f4b740', 'Six'], ['#5f78d6', '1 to 3']].map(([c, t]) => h('span', {}, h('i', { style: `background:${c}` }), t))),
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
  const { r, balls } = S.past, [a, b] = r.teams, win = a.runs > b.runs ? a : b.runs > a.runs ? b : null, pm = playerOfMatch(balls[0], balls[1]);
  const s1 = statsOf(balls[0]), s2 = statsOf(balls[1]), top1 = s1.batters[0], top2 = s2.batters[0], bw = [...s1.bowlers, ...s2.bowlers].sort((x, y) => y.wickets - x.wickets || x.runs - y.runs)[0];
  const chased = win === b, ov = overByOver(balls[1]).sort((x, y) => y.wickets - x.wickets)[0];
  const parts = [`${r.result}.`, `${a.name} made ${a.runs}/${a.wickets}${top1 ? `, with ${top1.name} top-scoring on ${top1.runs} off ${top1.balls}` : ''}.`,
    win ? (chased ? `${b.name} got there with ${plural(10 - b.wickets, 'wicket')} in hand${top2 ? `, ${top2.name} making ${top2.runs} off ${top2.balls}` : ''}.` : `${b.name} finished on ${b.runs}/${b.wickets}, ${a.runs - b.runs} short.`) : `${b.name} matched the total with ${b.runs}/${b.wickets}.`,
    bw && bw.wickets ? `${bw.name} had the best figures, ${bw.wickets}/${bw.runs}.` : null, ov && ov.wickets >= 2 ? `Over ${ov.over + 1} of the chase, which cost ${plural(ov.wickets, 'wicket')}, was the turning point.` : null].filter(Boolean);
  p.append(card('Player of the match', h('div', { class: 'card-b potm' }, h('span', { class: 'potm-av' }, initial(pm.name)), h('div', {}, h('b', {}, plink(pm.name)), h('span', {}, pm.line || 'Best all-round contribution')))));
  p.append(matchStory(balls[0], balls[1], r.teams.map((t) => TEAMS.find((x) => x.name === t.name) ?? { name: t.name, short: t.name.slice(0, 3).toUpperCase() }), S.m?.oversLimit ?? 5));
  p.append(card('How the match was won', h('div', { class: 'card-b' }, h('p', { class: 'story-p' }, parts.join(' ')))));
}
function scorecardPanel(p) {
  if (S.summary && S.summary.innings === S.m.innings - 1) p.append(card(`Innings ${S.summary.innings} summary`, h('div', { class: 'card-b' }, h('p', { style: 'margin:0 0 8px' }, S.summary.summary), h('ul', { style: 'margin:0;padding-left:20px' }, S.summary.highlights.map((x) => h('li', {}, x))))));
  scorecardCards(p, sc());
  p.append(factsCard(S.inn, S.m.oversLimit), ...trackCards(S.inn));
}
function scorecardCards(p, c, live = true) {
  const t = c.total;
  p.append(card(`${c.battingTeam} · ${c.innings % 2 === 0 ? '2nd' : '1st'} innings`, h('div', {},
    h('table', {}, h('thead', {}, th('Batter', 'R', 'B', '4s', '6s', 'SR')), h('tbody', {},
      c.batting.map((b) => h('tr', {}, h('td', { class: 'name' }, plink(b.name), live && b.onStrike ? ' *' : '', h('span', { class: 'how' }, b.out ? b.how : 'not out')), h('td', { class: 'strong' }, b.runs), h('td', {}, b.balls), h('td', {}, b.fours), h('td', {}, b.sixes), h('td', {}, b.strikeRate.toFixed(2)))),
      h('tr', {}, h('td', { colspan: 6, class: 'name' }, `Extras  ${c.extras.total}`, h('span', { class: 'how' }, `${plural(c.extras.wides, 'wide')}, ${plural(c.extras.noBalls, 'no-ball')}`))),
      h('tr', { class: 'total' }, h('td', { colspan: 6 }, `Total  ${t.runs}/${t.wickets}  (${t.overs} overs, RR ${Number(t.runRate).toFixed(2)})`)))),
    c.yetToBat.length ? h('p', { class: 'note' }, h('b', {}, 'Yet to bat  '), c.yetToBat.join(', ')) : null,
    c.fallOfWickets.length ? h('p', { class: 'note' }, h('b', {}, 'Fall of wickets  '), c.fallOfWickets.map((f) => `${f.runs}-${f.wicket} (${f.batter}, ${f.over} ov)`).join(', ')) : null)));
  p.append(card(`${c.bowlingTeam} bowling`, h('table', {}, h('thead', {}, th('Bowler', 'O', 'R', 'W', 'Econ')), h('tbody', {}, c.bowling.length ? c.bowling.map((x) => h('tr', {}, h('td', { class: 'name' }, plink(x.name)), h('td', {}, x.overs), h('td', {}, x.runs), h('td', { class: 'strong' }, x.wickets), h('td', {}, x.economy.toFixed(2)))) : h('tr', {}, h('td', { colspan: 5, class: 'empty' }, 'No balls bowled yet'))))));
}

function commentaryList(p, balls) {
  if (!balls.length) return p.append(card(null, h('div', { class: 'empty' }, 'Commentary appears with the first ball.')));
  const groups = new Map();
  for (const b of balls) { if (!groups.has(b.over)) groups.set(b.over, []); groups.get(b.over).push(b); }
  for (const over of [...groups.keys()].reverse()) {
    const bs = groups.get(over), done = bs.filter((b) => b.legal).length >= 6, runs = bs.reduce((a, b) => a + b.total, 0), end = bs.at(-1).score;
    p.append(h('section', { class: 'card' }, h('div', { class: 'c-over' }, h('span', {}, `Over ${over + 1}${done || S.route.name === 'result' ? '' : ' (in progress)'}`), h('span', {}, `${plural(runs, 'run')} · ${end.runs}/${end.wickets}`)), h('div', {}, [...bs].reverse().map(commentaryRow))));
  }
}

function predictPanel(p) {
  const m = S.m, c = battingTeam(m.innings);
  p.append(h('p', { class: 'p-lead' }, 'Guess how many runs the next over will score. It locks the moment the over starts, and you get one prediction per over.'));
  if (m.nextOver == null) return p.append(card(null, h('div', { class: 'empty' }, 'No over left to predict in this innings. The next innings opens in a moment.')));
  const mine = S.preds.find((x) => x.innings === m.innings && x.over === m.nextOver);
  const msg = h('p', { class: 'msg-line', role: 'status', 'aria-live': 'polite' }, mine ? `Locked in: ${mine.bucket} runs. Good luck!` : '');
  const opts = h('div', { class: 'opts', role: 'radiogroup', 'aria-label': 'Runs in the next over' });
  for (const [bk, tag] of [['0-5', 'A quiet over'], ['6-10', 'A decent over'], ['11+', 'A big over']]) opts.append(h('button', { class: 'opt', type: 'button', role: 'radio', 'aria-checked': mine ? mine.bucket === bk : S.pick === bk, disabled: !!mine, onclick: () => { S.pick = bk; repaint('predict'); } }, h('div', {}, h('b', {}, `${bk} runs`), h('br'), h('span', {}, tag))));
  const btn = h('button', { class: 'btn primary block', disabled: S.user ? !S.pick || !!mine : false, onclick: async () => {
    if (!S.user) return openAuth();
    btn.disabled = true;
    try { await api(`/matches/${MATCH}/predictions`, { method: 'POST', body: { innings: m.innings, over: m.nextOver, bucket: S.pick } }); toast('Prediction locked in'); await loadPreds(); }
    catch (e) { msg.textContent = e.status === 409 ? 'Too late, or you already predicted this over.' : e.message; btn.disabled = false; }
  } }, S.user ? 'Lock my prediction' : 'Sign in to predict');
  p.append(card(`Over ${m.nextOver + 1} · ${c.name} batting`, h('div', { class: 'card-b' }, opts, h('div', { class: 'pts' }, h('span', {}, h('b', {}, '+10'), ' right bucket'), h('span', {}, h('b', {}, '+3'), ' neighbouring bucket')), btn, msg)));
  if (S.user) p.append(card('Your predictions', S.preds.length ? h('table', {}, h('thead', {}, th('Over', 'Pick', 'Result')), h('tbody', {}, S.preds.slice(0, 8).map((x) => h('tr', {}, h('td', {}, `Over ${x.over + 1}`), h('td', {}, x.bucket), h('td', {}, x.scored ? h('span', { class: `pill ${x.points === 10 ? 'win' : x.points ? 'near' : ''}` }, `+${x.points}`) : h('span', { class: 'pill' }, 'Pending')))))) : h('div', { class: 'empty' }, 'No predictions yet. Make your first one above.')));
}
async function loadPreds() { if (!S.user) return; try { S.preds = (await api(`/matches/${MATCH}/predictions/me`)).predictions; repaint('predict'); } catch {} }

function boardPanel(p) {
  p.append(h('p', { class: 'p-lead' }, 'Fans ranked by prediction points in this match.'));
  if (!S.board) return p.append(h('div', { class: 'skeleton' }));
  if (!S.board.length) return p.append(card(null, h('div', { class: 'empty' }, 'No predictions yet. Be the first on the board.')));
  p.append(card('Top fans', h('div', {}, S.board.map((e) => h('div', { class: `lb${S.user && e.userId === S.user.id ? ' me' : ''}` }, h('span', { class: 'rank' }, e.rank), h('span', { class: 'av' }, initial(e.name)), h('div', { class: 'nm' }, e.name + (S.user && e.userId === S.user.id ? ' (you)' : ''), h('small', {}, plural(e.predictions, 'prediction'))), h('span', { class: 'pt' }, e.points))))));
}
async function loadBoard() { try { S.board = (await api(`/matches/${MATCH}/leaderboard`)).leaderboard; } catch { S.board = []; } repaint('leaderboard'); }

const bubble = (m) => h('div', { class: `bub${S.user && m.userId === S.user.id ? ' mine' : ''}` }, h('p', { class: 'who' }, m.name), h('p', {}, m.text));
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
function askPanel(p) {
  const out = h('div', { role: 'log', 'aria-live': 'polite', 'aria-label': 'Answers' });
  const input = h('input', { id: 'askIn', maxlength: '300', placeholder: 'Ask about this match', 'aria-label': 'Question about the match' });
  async function ask(q) {
    q = (q ?? input.value).trim(); if (!q) return; input.value = '';
    const item = h('div', { class: 'qa' }, h('p', { class: 'q' }, q), h('div', { class: 'skeleton' })); out.prepend(item);
    while (out.children.length > 8) out.lastChild.remove();
    try { const r = await api(`/matches/${MATCH}/ask`, { method: 'POST', body: { question: q } });
      item.lastChild.replaceWith(h('div', { class: `answer${r.grounded ? '' : ' refused'}` }, r.answer, h('small', {}, r.grounded ? `Answered from the recorded match data${r.source === 'llm' ? ' (AI, checked against the data)' : ''}` : 'The match data cannot answer this')));
      if ('speechSynthesis' in window && S.voice) speechSynthesis.speak(new SpeechSynthesisUtterance(r.answer)); }
    catch (e) { item.lastChild.replaceWith(h('div', { class: 'error', role: 'alert' }, e.message)); }
  }
  const mic = Rec ? h('button', { class: 'mic', type: 'button', 'aria-label': 'Ask by voice', onclick: () => { const r = new Rec(); r.lang = 'en-IN'; S.voice = true; r.onresult = (e) => ask(e.results[0][0].transcript); r.onerror = () => toast('Voice input is unavailable'); r.start(); toast('Listening'); } }, icon('mic')) : null;
  p.append(h('p', { class: 'p-lead' }, 'Ask a question and get an answer straight from the recorded balls. If the data can’t answer, it will say so.'),
    card(null, h('div', { class: 'card-b' }, h('form', { class: 'ask-form', onsubmit: (e) => { e.preventDefault(); ask(); } }, input, mic, h('button', { class: 'btn primary', type: 'submit' }, 'Ask')),
      h('div', { class: 'chips' }, ['Who is the top scorer?', 'What is the score?', 'What is the required run rate?', 'Who is bowling?', 'How many sixes?'].map((q) => h('button', { type: 'button', onclick: () => ask(q) }, q))), out)));
}

/* ---------- the four main pages: news, tickets, ask AI, play ---------- */
const pageHead = (t, sub) => h('div', { class: 'page-h' }, h('h1', {}, t), sub ? h('p', {}, sub) : null);
function miniScore() {
  const m = S.m; if (!m) return h('div', { id: 'mini', class: 'skeleton', style: 'height:96px;margin-bottom:14px' });
  const c = sc(), bat = battingTeam(m.innings), t = c.total, other = fixtureOf(liveNo()).teams.find((x) => x.name !== bat.name);
  return h('a', { id: 'mini', class: 'mini', href: '#/match/live', 'aria-label': `Live: ${bat.name} ${t.runs} for ${t.wickets}. Open the match` },
    h('div', { class: 'mini-top' }, badgeEl('live'), h('span', {}, matchLabel(liveNo()))),
    h('div', { class: 'mini-row' }, h('span', { class: 'mini-t' }, h('img', { src: bat.logo, alt: '' }), bat.name), h('span', { class: 'mini-sc' }, `${t.runs}/${t.wickets}`, h('small', {}, `(${t.overs})`))),
    h('div', { class: 'mini-row', style: 'margin-top:6px' }, h('span', { class: 'mini-t', style: 'color:var(--muted)' }, h('img', { src: other.logo, alt: '' }), other.name), h('span', { class: 'mini-sc', style: 'color:var(--muted)' }, m.target != null ? String(m.target - 1) : 'Yet to bat')),
    h('p', {}, liveStatus(m, c)));
}
const paintMini = () => { const el = $('#mini'); if (el) el.replaceWith(miniScore()); };

const storyHref = (a) => (a.kind === 'live' ? '#/match/live' : a.kind === 'result' || a.kind === 'feature' ? `#/result/${a.matchNo}/scorecard` : `#/event/${a.matchNo}`);
function storyCard(a, lead = false) {
  return h('a', { class: `story${lead ? ' lead' : ''}`, href: storyHref(a) }, h('span', { class: `story-tag k-${a.kind}` }, a.tag), h('h3', {}, a.title), h('p', {}, a.summary),
    h('div', { class: 'story-foot' }, a.teams.map((n) => crest(n, 22)), h('span', {}, a.competition), h('span', { class: 'go' }, a.kind === 'preview' || a.kind === 'record' ? 'Ground and tickets' : a.kind === 'live' ? 'Watch live' : 'Scorecard')));
}
async function newsView() {
  const v = $('#view'), tok = S.nav, head = pageHead('News', 'Stories written from the simulated matches');
  v.replaceChildren(head, skel(), skel());
  let d; try { d = await api('/news'); } catch (e) { if (tok === S.nav) v.replaceChildren(head, errBox(`Couldn't load the news: ${e.message}`, newsView)); return; }
  if (tok !== S.nav) return;
  v.replaceChildren(head, storyCard(d.articles[0], true), ...d.articles.slice(1).map((a) => storyCard(a)));
}
/* ---------- series (each league, tournament or tour has its own table, stats and teams), team and player pages ---------- */
const compOf = (slug) => seriesOfTeam(slug)?.name ?? '';
const failBox = (what, retry) => (e) => errBox(`Couldn't load ${what}: ${e.message}`, retry);
const teamTile = (t, sub) => h('a', { class: 'team-tile', href: `#/team/${t.slug}` }, h('img', { src: t.logo, alt: '', width: 44, height: 44 }), h('b', {}, t.name), h('span', {}, following(t.slug) ? '★ Following' : sub));
const seriesLink = (x) => h('a', { class: 'link-row series-item', href: `#/series/${x.slug}` }, h('span', { class: 'series-logos' }, x.teams.slice(0, 4).map((t) => h('img', { src: t.logo, alt: '', width: 28, height: 28 }))), h('span', {}, h('b', {}, x.name), h('small', {}, x.hasTable ? `${x.teams.length} teams` : 'International tour')), h('span', { class: 'go', 'aria-hidden': 'true' }, '›'));
function seriesListView() {
  const v = $('#view'), group = (title, list) => card(title, h('div', {}, list.map(seriesLink)));
  v.replaceChildren(pageHead('Series', 'Pick a series for its matches, stats and teams'), group('Leagues and tournaments', SERIES.filter((x) => x.hasTable)), group('International tours', SERIES.filter((x) => !x.hasTable)));
}
const GROUPS = ['Batting', 'Bowling', 'Team'];
const formDots = (form) => h('span', { class: 'form-dots', 'aria-label': `Recent form, newest first: ${form.join(' ') || 'none'}` }, form.map((f) => h('i', { class: `fm ${f}`, 'aria-hidden': 'true' }, f)));
const LOWER_IS_BETTER = ['economy', 'bowlingStrikeRate', 'bestBowling'];
/** A bar comparing each row with the leader. Only where a bigger number is better, so it cannot mislead. */
const barFor = (c, x) => (LOWER_IS_BETTER.includes(c.key) ? null : h('span', { class: 'sbar', 'aria-hidden': 'true' }, h('span', { style: `width:${Math.max(4, Math.round((parseFloat(x.value) / parseFloat(c.rows[0].value)) * 100))}%` })));
function seriesOverview(d) {
  const cat = (k) => d.stats.find((c) => c.key === k), logoOf = (team) => d.teams.find((t) => t.name === team)?.logo;
  const leader = (k) => { const c = cat(k), x = c.rows[0]; return h('a', { class: 'leader', href: `#/series/${d.slug}/stats/${k}` }, h('small', {}, c.title), h('strong', {}, x ? x.value : '–'), h('span', { class: 'leader-who' }, x && logoOf(x.team) ? h('img', { src: logoOf(x.team), alt: '', width: 22, height: 22 }) : null, h('b', {}, x ? x.name : 'No one yet'))); };
  const all = d.boundaries.fours + d.boundaries.sixes, last = d.results[0];
  return [
    d.score ? card('Series score', h('div', { class: 'tiles', style: 'padding:12px 16px 16px' }, d.score.map((t) => tile(String(t.won), t.name)), d.tied ? tile(String(d.tied), 'tied') : null)) : null,
    h('div', { class: 'leader-grid' }, ['runs', 'wickets', 'sixes', 'strikeRate'].map(leader)),
    all ? card('Boundary meter', h('div', { class: 'bmeter' }, h('div', { class: 'bmeter-n' }, h('span', {}, h('b', {}, d.boundaries.fours), ' fours'), h('span', {}, h('b', {}, d.boundaries.sixes), ' sixes')), h('div', { class: 'bmeter-bar', 'aria-hidden': 'true' }, h('span', { style: `flex:${d.boundaries.fours}` }), h('span', { style: `flex:${d.boundaries.sixes}` })))) : null,
    d.table?.length ? card('Team form', h('div', {}, d.table.slice(0, 5).map((r, i) => h('a', { class: 'link-row form-line', href: `#/team/${r.slug}` }, h('span', { class: 'rank' }, i + 1), h('img', { src: r.logo, alt: '', width: 24, height: 24 }), h('b', {}, r.short), formDots(r.form), h('strong', {}, `${r.points} pts`))), h('a', { class: 'link more-link', href: `#/series/${d.slug}/table` }, 'Full points table ›'))) : null,
    last ? card('Latest result', h('a', { class: 'hist-r link-row', href: `#/result/${last.matchNo}/scorecard` }, h('div', { class: 'hist-s' }, h('span', {}, last.teams.map((t) => `${t.name} ${t.runs}/${t.wickets}`).join('  v  '))), h('div', { class: 'hist-t' }, h('span', {}, last.result), h('span', {}, `Match ${last.matchNo}`)))) : null,
    card('Squads', h('div', { class: 'squad-row' }, d.teams.map((t) => h('a', { href: `#/team/${t.slug}` }, h('img', { src: t.logo, alt: '', width: 40, height: 40 }), h('span', {}, t.short))))),
  ];
}
function seriesStats(d, key) {
  const who = (c, x) => (c.group === 'Team' ? x.name : plink(x.name)), by = (x) => [x.team, x.note].filter(Boolean).join(' · ');
  const one = d.stats.find((c) => c.key === key);
  if (one) return [h('a', { class: 'link back-link', href: `#/series/${d.slug}/stats` }, '‹ All stats'),
    card(one.title, h('div', {}, one.rows.length ? one.rows.map((x, i) => h('div', { class: 'prow' }, h('i', {}, i + 1), h('div', {}, h('b', {}, who(one, x)), h('small', {}, by(x))), h('strong', {}, x.value), barFor(one, x))) : h('div', { class: 'empty' }, `Nobody has one yet.${one.rule ? ` ${one.rule}.` : ''}`))),
    one.rule && one.rows.length ? h('p', { class: 'fine' }, `${one.rule}.`) : null];
  return GROUPS.map((g) => card(g, h('div', {}, d.stats.filter((c) => c.group === g).map((c) => { const top = c.rows[0];
    return h('a', { class: 'link-row stat-row', href: `#/series/${d.slug}/stats/${c.key}` }, h('span', {}, h('small', {}, c.title), h('b', {}, top ? top.name : 'No one yet')), h('strong', {}, top ? top.value : '–'), h('span', { class: 'go', 'aria-hidden': 'true' }, '›')); }))));
}
function seriesTable(d) {
  return [card('Points table', d.table.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'ptable' }, h('thead', {}, th('Team', 'P', 'W', 'L', 'T', 'NRR', 'Pts')),
    h('tbody', {}, d.table.map((r) => h('tr', {}, h('td', { class: 'name' }, h('a', { class: 'plink tm', href: `#/team/${r.slug}` }, r.logo ? h('img', { src: r.logo, alt: '', width: 22, height: 22 }) : null, r.short), formDots(r.form)), h('td', {}, r.played), h('td', {}, r.won), h('td', {}, r.lost), h('td', {}, r.tied), h('td', {}, (r.nrr > 0 ? '+' : '') + r.nrr.toFixed(2)), h('td', { class: 'strong' }, r.points)))))) : h('div', { class: 'empty' }, 'No results yet. The table fills in as matches finish.')),
    h('p', { class: 'fine' }, '2 points for a win, 1 for a tie. Ranked by points, then net run rate.')];
}
function seriesMatches(d) {
  const next = Array.from({ length: FIXTURES.length }, (_, i) => liveNo() + i).filter((no) => seriesOf(no).slug === d.slug).slice(0, 3);
  const nextCard = (no) => { const f = fixtureOf(no), live = no === liveNo(); return h('a', { class: 'hist-r link-row', href: live ? '#/match/live' : `#/event/${no}` }, h('div', { class: 'hist-s' }, h('span', {}, `${f.teams[0].name} v ${f.teams[1].name}`), h('span', {}, live ? 'Live' : 'Upcoming')), h('div', { class: 'hist-t' }, h('span', {}, `Match ${no} · ${f.venue.name}, ${f.venue.city}`))); };
  return [d.score ? card('Series score', h('div', { class: 'tiles', style: 'padding:12px 16px 16px' }, d.score.map((t) => tile(String(t.won), t.name)), d.tied ? tile(String(d.tied), 'tied') : null)) : null,
    next.length ? card('Live and upcoming', h('div', { class: 'hist' }, next.map(nextCard))) : null,
    card('Results', d.results.length ? h('div', { class: 'hist' }, d.results.map((m) => h('a', { class: 'hist-r link-row', href: `#/result/${m.matchNo}/scorecard` }, h('div', { class: 'hist-s' }, h('span', {}, m.teams.map((t) => `${t.name} ${t.runs}/${t.wickets}`).join('  v  '))), h('div', { class: 'hist-t' }, h('span', {}, m.result), h('span', {}, `Match ${m.matchNo}`))))) : h('div', { class: 'empty' }, 'No finished matches in this series yet.'))];
}
async function seriesView(slug, tab, key) {
  const v = $('#view'), tok = S.nav, meta = SERIES.find((x) => x.slug === slug);
  if (!meta) return v.replaceChildren(card(null, h('div', { class: 'empty' }, 'That series does not exist. ', h('a', { class: 'link', href: '#/series' }, 'See all series'))));
  const tabs = [['overview', 'Overview'], ['matches', 'Matches'], ...(meta.hasTable ? [['table', 'Table']] : []), ['stats', 'Stats'], ['teams', 'Teams']];
  if (!tabs.some(([k]) => k === tab)) tab = 'overview';
  const head = pageHead(meta.name, meta.hasTable ? 'Simulated league' : 'Simulated international tour'), seg = h('nav', { class: 'seg stats-seg', 'aria-label': `${meta.name} sections` }, tabs.map(([k, t]) => h('a', { class: 'seg-b', href: `#/series/${slug}/${k}`, 'aria-pressed': String(k === tab) }, t)));
  v.replaceChildren(head, seg, skel());
  let d; try { d = await api(`/series/${slug}`); } catch (e) { if (tok === S.nav) v.replaceChildren(head, seg, failBox('the series', () => seriesView(slug, tab, key))(e)); return; }
  if (tok !== S.nav) return;
  const body = tab === 'overview' ? seriesOverview(d) : tab === 'stats' ? seriesStats(d, key) : tab === 'table' ? seriesTable(d) : tab === 'teams' ? [h('div', { class: 'team-grid' }, d.teams.map((t) => teamTile(t, meta.name)))] : seriesMatches(d);
  v.replaceChildren(head, seg, ...body.filter(Boolean));
}
const rolePill = (x) => [x.role, x.captain ? 'Captain' : null, x.keeper ? 'Wicketkeeper' : null].filter(Boolean).join(' · ');
async function teamView(slug) {
  const v = $('#view'), tok = S.nav; v.replaceChildren(skel(), skel());
  let d; try { d = await api(`/teams/${slug}`); } catch (e) { if (tok === S.nav) v.replaceChildren(e.status === 404 ? card(null, h('div', { class: 'empty' }, 'That team does not exist. ', h('a', { class: 'link', href: '#/series' }, 'See all series'))) : failBox('the team', () => teamView(slug))(e)); return; }
  if (tok !== S.nav) return;
  const t = d.team, r = d.record, followBtn = h('button', { class: 'btn follow', type: 'button', 'aria-pressed': String(following(slug)), onclick: () => { toggleFollow(t); followBtn.setAttribute('aria-pressed', String(following(slug))); followBtn.textContent = following(slug) ? '★ Following' : 'Follow'; } }, following(slug) ? '★ Following' : 'Follow');
  v.replaceChildren(h('section', { class: 'card team-head' }, h('img', { src: t.logo, alt: '', width: 72, height: 72 }), h('div', {}, h('h1', {}, t.name), h('p', {}, h('a', { class: 'link', href: `#/series/${seriesOfTeam(slug)?.slug}` }, compOf(slug)))), followBtn),
    card('Record', h('div', {}, h('div', { class: 'tiles four', style: 'padding:12px 16px' }, tile(String(r.played), 'played'), tile(String(r.won), 'won'), tile(String(r.lost), 'lost'), tile(String(r.tied), 'tied')),
      d.form.length ? h('div', { class: 'form-row' }, h('span', {}, 'Form'), d.form.map((f) => h('i', { class: `fm ${f}` }, f))) : h('p', { class: 'fine' }, 'No matches played yet.'))),
    d.recent.length ? card('Recent results', h('div', { class: 'hist' }, d.recent.map((x) => h('a', { class: 'hist-r link-row', href: `#/result/${x.matchNo}/scorecard` }, h('div', { class: 'hist-t' }, h('span', {}, x.competition), h('span', {}, `Match ${x.matchNo}`)), h('div', { class: 'hist-s' }, h('span', {}, h('i', { class: `fm ${x.result}` }, x.result), `v ${x.opponent}`), h('span', {}, x.line)))))) : null,
    d.headToHead.length ? card('Head to head', h('div', { class: 'hist' }, d.headToHead.map((x) => h('div', { class: 'hist-r' }, h('div', { class: 'hist-s' }, h('span', {}, crest(x.opponent, 20), x.opponent), h('span', {}, `${x.won}-${x.lost}${x.tied ? `-${x.tied}` : ''}`)), h('div', { class: 'hist-t' }, h('span', {}, `${plural(x.played, 'match')} played`)))))) : null,
    card('Squad', h('div', {}, d.squad.map((x, k) => h('div', { class: 'prow' }, h('i', {}, k + 1), h('div', {}, h('b', {}, plink(x.name)), h('small', {}, rolePill(x))), h('a', { class: 'link', href: `#/player/${encodeURIComponent(x.name)}`, 'aria-label': `${x.name} profile` }, '›'))))));
}
async function playerView(name) {
  const v = $('#view'), tok = S.nav; v.replaceChildren(skel(), skel());
  let d; try { d = await api(`/players/${encodeURIComponent(name)}`); } catch (e) { if (tok === S.nav) v.replaceChildren(e.status === 404 ? card(null, h('div', { class: 'empty' }, 'No such player. ', h('a', { class: 'link', href: '#/series' }, 'See all series'))) : failBox('the player', () => playerView(name))(e)); return; }
  if (tok !== S.nav) return;
  const b = d.batting, w = d.bowling, ov = `${Math.floor(w.balls / 6)}.${w.balls % 6}`;
  v.replaceChildren(h('section', { class: 'card team-head' }, h('span', { class: 'potm-av big' }, initial(d.name)), h('div', {}, h('h1', {}, d.name), h('p', {}, rolePill(d)), h('a', { class: 'plink tm', href: `#/team/${d.teamSlug}` }, h('img', { src: d.logo, alt: '', width: 20, height: 20 }), d.team))),
    card('Batting', b.innings ? h('div', { class: 'tiles', style: 'padding:12px 16px 16px' }, tile(String(b.runs), 'runs'), tile(String(b.innings), 'innings'), tile(String(b.best), 'best score'), tile(b.strikeRate.toFixed(1), 'strike rate'), tile(String(b.fours), 'fours'), tile(String(b.sixes), 'sixes'), tile(b.average == null ? '–' : b.average.toFixed(1), 'average')) : h('div', { class: 'empty' }, 'Has not batted yet.')),
    card('Bowling', w.innings ? h('div', { class: 'tiles', style: 'padding:12px 16px 16px' }, tile(String(w.wickets), 'wickets'), tile(ov, 'overs'), tile(w.economy.toFixed(2), 'economy'), tile(w.best ?? '–', 'best figures')) : h('div', { class: 'empty' }, 'Has not bowled yet.')),
    d.recent.length ? card('Recent innings', h('div', { class: 'hist' }, d.recent.map((x) => h('div', { class: 'hist-r' }, h('div', { class: 'hist-s' }, h('span', {}, `Innings ${x.innings}`), h('span', {}, `${x.runs}${x.out ? '' : '*'} (${x.balls})`)))))) : null,
    h('p', { class: 'fine' }, 'All figures come from the simulated matches played so far.'));
}
function ticketRow(no) {
  const f = fixtureOf(no), [a, b] = f.teams;
  return h('div', { class: 'tk-card' }, h('div', { class: 'tk-logos' }, h('img', { src: a.logo, alt: '' }), h('img', { src: b.logo, alt: '' })),
    h('div', { class: 'tk-mid' }, h('b', {}, `${a.short} v ${b.short}`), h('span', {}, `${f.competition} · ${f.venue.name}, ${f.venue.city}`), h('span', { class: 'eta-line' }, etaEl(no))),
    h('div', { class: 'tk-from' }, 'from', h('b', {}, money(12))), h('a', { class: 'btn primary', href: `#/event/${no}/tickets`, 'aria-label': `Book ${a.name} v ${b.name}` }, 'Book'));
}
async function ticketsView() {
  const v = $('#view'), tok = S.nav, head = pageHead('Tickets', 'Book demo seats for upcoming matches. No payment is taken.');
  if (!S.m) return v.replaceChildren(head, skel(), skel());
  const mine = h('div');
  v.replaceChildren(head, h('h2', { class: 'sec-h' }, 'Upcoming matches'), ...[1, 2, 3, 4, 5, 6].map((k) => ticketRow(liveNo() + k)), h('h2', { class: 'sec-h' }, 'Your tickets'), mine);
  if (!S.user) return mine.replaceChildren(h('div', { class: 'prompt-card' }, h('p', {}, 'Sign in to book seats and see your tickets here.'), h('button', { class: 'btn primary', onclick: () => openAuth('login') }, 'Sign in')));
  if (!S.tickets) { try { S.tickets = (await api('/me/tickets')).tickets; } catch { S.tickets = []; } }
  if (tok !== S.nav) return;
  mine.replaceChildren(S.tickets.length ? S.tickets.map((t) => h('div', { class: 'card tk-item' }, h('div', {}, h('b', {}, t.teams.join(' v ')), h('div', { class: 'p-lead', style: 'margin:2px 0 0' }, `${t.venue.name}, ${t.venue.city}`), h('div', { class: 'p-lead', style: 'margin:2px 0 0' }, `${t.qty} × ${t.standName} · ${money(t.total)}`)), h('span', { class: 'tk-code' }, t.ref))) : h('div', { class: 'prompt-card' }, h('p', { style: 'margin:0' }, 'No tickets yet. Pick a match above.')));
}
function askView() {
  const v = $('#view'), box = h('div');
  v.replaceChildren(pageHead('Ask AI', 'Ask anything about the live match'), miniScore(), box); askPanel(box);
}
function playView() {
  const v = $('#view'), box = h('div');
  v.replaceChildren(pageHead('Play', 'Predict the next over and climb the leaderboard'), miniScore(), box);
  if (!S.m) return box.append(skel());
  predictPanel(box); boardPanel(box);
  if (S.board === null) loadBoard(); if (S.user && !S.preds.length) loadPreds();
}

/* ---------- account ---------- */
async function accountView() {
  const v = $('#view'), tok = S.nav;
  if (!S.user) {
    const perk = (t) => h('li', {}, h('i', {}, '✓'), h('span', {}, t));
    return v.replaceChildren(h('div', { class: 'acc' }, h('section', { class: 'card' }, h('div', { class: 'card-b' },
      h('h1', { style: 'margin:0;font-size:20px' }, 'Your Krikbuzz account'), h('p', { class: 'p-lead', style: 'margin:4px 0 0' }, 'Sign in with Google, your email or your phone, to:'),
      h('ul', { class: 'perks' }, perk('Predict the next over and earn points'), perk('Climb the match leaderboard'), perk('Chat with other fans live')),
      h('div', { class: 'acc-actions', style: 'padding:0' }, h('button', { class: 'btn primary', onclick: () => openAuth() }, 'Sign in')))), settingsCard()));
  }
  if (!S.tickets) { try { S.tickets = (await api('/me/tickets')).tickets; } catch { S.tickets = []; } }
  const draw = () => {
    const u = S.acct?.user ?? S.user, st = S.acct?.stats;
    const rows = h('dl', { class: 'rows' }, [['Name', u.name], ['Email', u.email ? maskEmail(u.email) : S.acct ? 'Not added' : '…'], ['Mobile', u.phone ? maskPhone(u.phone) : S.acct ? 'Not added' : '…'], ['Member since', u.createdAt ? since(u.createdAt) : '—']].map(([k, val]) => h('div', { class: 'row' }, h('dt', {}, k), h('dd', {}, val))));
    const form = () => {
      const name = h('input', { id: 'eName', value: u.name, maxlength: '50', autocomplete: 'name' }), phone = h('input', { id: 'ePhone', value: u.phone || '', type: 'tel', inputmode: 'tel', maxlength: '20', autocomplete: 'tel', placeholder: '+91 98765 43210' });
      const err = h('p', { class: 'error', role: 'alert', hidden: true });
      return h('form', { class: 'acc-form', onsubmit: async (e) => {
        e.preventDefault(); err.hidden = true;
        try { const r = await api('/me', { method: 'PATCH', body: { name: name.value, phone: phone.value } }); S.acct = r; S.user = slimUser(r.user); localStorage.setItem('kb_user', JSON.stringify(S.user)); S.editing = false; paintAuth(); toast('Profile updated'); draw(); }
        catch (x) { err.textContent = x.message; err.hidden = false; }
      } }, h('label', {}, 'Name', name), h('label', {}, 'Mobile number (optional)', phone), err,
        h('div', { class: 'dlg-actions' }, h('button', { class: 'btn primary', type: 'submit' }, 'Save'), h('button', { class: 'btn quiet', type: 'button', onclick: () => { S.editing = false; draw(); } }, 'Cancel')));
    };
    if (tok !== S.nav) return;
    v.replaceChildren(h('div', { class: 'acc' },
      h('section', { class: 'card' }, h('div', { class: 'acc-head' }, h('span', { class: 'acc-av', 'aria-hidden': 'true' }, initial(u.name)), h('div', { style: 'min-width:0' }, h('h1', { class: 'acc-name', style: 'margin:0' }, u.name), h('div', { class: 'acc-mail' }, u.email ? maskEmail(u.email) : u.phone ? maskPhone(u.phone) : ''), h('span', { class: 'pillrole' }, u.role === 'admin' ? 'Admin' : 'Fan')))),
      h('section', { class: 'card' }, h('div', { class: 'card-h' }, h('span', {}, 'Your details'), S.editing ? null : h('button', { class: 'link', onclick: () => { S.editing = true; draw(); $('#eName')?.focus(); } }, 'Edit')), S.editing ? form() : rows),
      h('section', { class: 'card' }, h('div', { class: 'card-h' }, 'Your prediction record'), st ? h('div', { class: 'stats' }, [['Predictions', st.predictions], ['Points', st.points], ['Exact', st.exact]].map(([k, n]) => h('div', { class: 'stat' }, h('b', {}, n), h('span', {}, k)))) : h('div', { class: 'skeleton', style: 'margin:12px' })),
      h('section', { class: 'card' }, h('div', { class: 'card-h' }, 'Your tickets'), S.tickets.length ? S.tickets.map((t) => h('div', { class: 'tk-item' }, h('div', {}, h('b', {}, t.teams.join(' v ')), h('div', { class: 'p-lead', style: 'margin:2px 0 0' }, `${t.venue.name}, ${t.venue.city}`), h('div', { class: 'p-lead', style: 'margin:2px 0 0' }, `${t.qty} × ${t.standName} · ${money(t.total)}`)), h('span', { class: 'tk-code' }, t.ref))) : h('div', { class: 'empty' }, 'No tickets yet. Open an upcoming match and choose Overview & tickets.')),
      settingsCard(),
      h('div', { class: 'acc-actions', style: 'padding:0' }, h('button', { class: 'btn', onclick: replayWelcome }, 'Show welcome screen'), h('button', { class: 'btn', onclick: signOut }, 'Sign out'))));
  };
  draw();
  try { S.acct = await api('/me'); if (tok === S.nav && !S.editing) draw(); } catch (e) { if (e.status === 401) signOut(); }
}

const replayWelcome = () => { localStorage.removeItem('kb_welcome'); sessionStorage.removeItem('kb_boot'); location.reload(); };

/* ---------- sign in: Google, a code by email, or a code by phone ---------- */
const maskEmail = (e) => (e ? `${e.split('@')[0].slice(0, 1)}***@${e.split('@')[1]}` : '');
const maskPhone = (p) => (p ? (p.length <= 6 ? '••••' : `${p.slice(0, 3)}${'•'.repeat(p.length - 5)}${p.slice(-2)}`) : '');
function openAuth() { const here = location.hash || '#/'; if (!here.startsWith('#/signin')) sessionStorage.setItem('kb_next', here); location.hash = '#/signin'; }
function finishSignIn(r) {
  S.token = r.token; S.user = slimUser(r.user); S.acct = null; localStorage.setItem('kb_token', r.token); localStorage.setItem('kb_user', JSON.stringify(S.user));
  paintAuth(); toast(`Welcome, ${r.user.name}`); loadPreds();
  const next = sessionStorage.getItem('kb_next') || '#/'; sessionStorage.removeItem('kb_next'); location.hash = next.startsWith('#/signin') ? '#/' : next; route(true);
}
let gsiLoad;
const loadGoogle = () => (gsiLoad ??= new Promise((ok, no) => { const sc = h('script', { src: 'https://accounts.google.com/gsi/client', async: true, onload: ok, onerror: () => { gsiLoad = null; no(new Error('Google did not load')); } }); document.head.append(sc); }));
async function signInView() {
  if (S.user) { location.hash = '#/account'; return; }
  const v = $('#view'), tok = S.nav; let cfg = { google: null, email: false, phone: false };
  try { cfg = await api('/auth/config'); } catch {}
  if (tok !== S.nav) return;
  let step = 'choose', ch = null, to = '', timer = 0;
  const box = h('section', { class: 'card signin-card' });
  const say = h('p', { class: 'error', role: 'alert', hidden: true });
  const fail = (m) => { say.textContent = m; say.hidden = false; };
  const draw = () => { clearInterval(timer); say.hidden = true; box.replaceChildren(...({ choose, target: targetStep, code: codeStep })[step]()); const f = box.querySelector('input'); if (f) f.focus(); };
  const choice = (label, sub, ico, on, ok) => h('button', { class: 'signin-opt', type: 'button', disabled: !ok, onclick: on }, h('span', { class: 'signin-ico' }, ico), h('span', {}, h('b', {}, label), h('small', {}, ok ? sub : 'Not available yet')), ok ? h('span', { class: 'chev', 'aria-hidden': 'true' }, '›') : null);
  const svgIcon = (id) => { const e = h('span'); e.innerHTML = `<svg class="ic" aria-hidden="true"><use href="#${id}"/></svg>`; return e.firstChild; };
  /* A fresh deploy has no email, SMS or Google keys yet. Without this, nobody could sign in until they are added. */
  function passwordStep() {
    let making = false;
    const name = h('input', { id: 'pName', autocomplete: 'name', maxlength: '50' }), email = h('input', { id: 'pEmail', type: 'email', autocomplete: 'email', maxlength: '254' }), pass = h('input', { id: 'pPass', type: 'password', autocomplete: 'current-password', maxlength: '128' });
    const nameRow = h('div', { hidden: true }, h('label', { for: 'pName' }, 'Name'), name), title = h('h1', {}, 'Sign in'), go = h('button', { class: 'btn primary block', type: 'submit' }, 'Sign in');
    const swap = h('button', { class: 'btn quiet', type: 'button', onclick: () => { making = !making; nameRow.hidden = !making; say.hidden = true; pass.autocomplete = making ? 'new-password' : 'current-password'; title.textContent = go.textContent = making ? 'Create account' : 'Sign in'; swap.textContent = making ? 'I already have an account' : 'Create a new account'; } }, 'Create a new account');
    return [title, h('p', { class: 'p-lead' }, 'Use your email and a password of at least 8 characters.'),
      h('form', { class: 'signin-form', novalidate: true, onsubmit: async (e) => {
        e.preventDefault(); say.hidden = true; go.disabled = true;
        try { finishSignIn(await api(`/auth/${making ? 'signup' : 'login'}`, { method: 'POST', body: making ? { name: name.value, email: email.value, password: pass.value } : { email: email.value, password: pass.value } })); }
        catch (x) { fail(x.message); go.disabled = false; }
      } }, nameRow, h('label', { for: 'pEmail' }, 'Email address'), email, h('label', { for: 'pPass' }, 'Password'), pass, say, go), swap, privacyNote()];
  }
  function choose() {
    if (!cfg.google && !cfg.email && !cfg.phone) return passwordStep();
    const g = h('div', { class: 'gslot' });
    const googleBtn = cfg.google ? g : choice('Continue with Google', 'Use your Google account', h('b', { class: 'g-mark' }, 'G'), () => {}, false);
    if (cfg.google) loadGoogle().then(() => {
      window.google.accounts.id.initialize({ client_id: cfg.google, callback: async ({ credential }) => { try { finishSignIn(await api('/auth/google', { method: 'POST', body: { credential } })); } catch (e) { fail(e.message); } } });
      window.google.accounts.id.renderButton(g, { theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', width: Math.min(340, box.clientWidth - 40 || 320) });
    }).catch(() => { g.replaceChildren(h('p', { class: 'fine' }, 'Google sign-in could not load. Check your connection.')); });
    return [h('h1', {}, 'Sign in'), h('p', { class: 'p-lead' }, 'Pick whichever is easiest. There is no password to remember.'), googleBtn,
      choice('Continue with email', 'We email you a 6-digit code', svgIcon('i-mail'), () => { ch = 'email'; step = 'target'; draw(); }, cfg.email),
      choice('Continue with phone', 'We text you a 6-digit code', svgIcon('i-phone'), () => { ch = 'phone'; step = 'target'; draw(); }, cfg.phone), say, privacyNote()];
  }
  const privacyNote = () => h('p', { class: 'fine signin-note' }, 'Your email and number are used only to sign you in. They are stored encrypted and are never shown to other fans.');
  const back = (txt, on) => h('button', { class: 'btn quiet', type: 'button', onclick: on }, txt);
  function targetStep() {
    const email = ch === 'email', input = h('input', { id: 'sTarget', name: email ? 'email' : 'tel', type: email ? 'email' : 'tel', inputmode: email ? 'email' : 'tel', autocomplete: email ? 'email' : 'tel', maxlength: '60', required: true, placeholder: email ? 'you@gmail.com' : '+91 98765 43210', value: email ? '' : '+91 ' });
    const go = h('button', { class: 'btn primary block', type: 'submit' }, 'Send code');
    return [h('h1', {}, email ? 'Your email' : 'Your phone number'), h('p', { class: 'p-lead' }, email ? 'We will send a 6-digit code to this address.' : 'Include the country code. We will text you a 6-digit code.'),
      h('form', { class: 'signin-form', novalidate: true, onsubmit: async (e) => {
        e.preventDefault(); say.hidden = true; go.disabled = true; go.textContent = 'Sending…';
        try { const r = await api('/auth/otp/request', { method: 'POST', body: { channel: ch, target: input.value } }); to = { masked: r.to, target: input.value, resendIn: r.resendIn }; step = 'code'; draw(); }
        catch (x) { fail(x.message); go.disabled = false; go.textContent = 'Send code'; }
      } }, h('label', { for: 'sTarget' }, email ? 'Email address' : 'Mobile number'), input, say, go), back('‹ Other ways to sign in', () => { step = 'choose'; draw(); }), privacyNote()];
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
  if (S.user) { a.setAttribute('aria-label', `Account: ${S.user.name}`); a.href = '#/account'; a.append(h('span', { class: 'av-sm' }, initial(S.user.name))); }
  else { a.setAttribute('aria-label', 'Sign in'); a.href = '#/account'; a.classList.add('signin'); a.append('Sign in'); a.onclick = (e) => { e.preventDefault(); openAuth(); }; }
}
function signOut() { S.token = S.user = S.acct = S.tickets = null; S.preds = []; S.editing = false; localStorage.removeItem('kb_token'); localStorage.removeItem('kb_user'); paintAuth(); toast('Signed out'); if (S.route.name === 'account') accountView(); else route(true); }

/* ---------- wicket alerts ---------- */
/* keeps the server's copy of this browser's alert choice in step, so wickets arrive even with the app closed */
async function syncPush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  try {
    const reg = await navigator.serviceWorker.ready; let sub = await reg.pushManager.getSubscription();
    const send = (path, body) => fetch(`/api/push/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!S.alerts || Notification.permission !== 'granted') { if (sub) { await send('unsubscribe', { endpoint: sub.endpoint }); await sub.unsubscribe(); } return; }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: (await (await fetch('/api/push/key')).json()).key });
    await send('subscribe', { endpoint: sub.endpoint, wk: S.prefs.wk, start: S.prefs.start });
  } catch { /* no push service here: alerts still work while the app is open */ }
}
function paintAlerts() { $('#alerts').setAttribute('aria-pressed', S.alerts); }
$('#alerts').onclick = async () => {
  if (!S.alerts && 'Notification' in window && Notification.permission !== 'granted') { if ((await Notification.requestPermission()) !== 'granted') return toast('Notifications are blocked in your browser'); }
  S.alerts = !S.alerts; localStorage.setItem('kb_alerts', S.alerts ? '1' : '0'); paintAlerts(); syncPush(); toast(S.alerts ? 'Wicket alerts are on' : 'Wicket alerts are off');
};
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
/** Wickets, 25s, 50s and 100s, with a buzz or beep. Only my teams, if that is switched on and I follow any. */
function ballEvents(b) {
  if (!recent(b)) return;
  const no = Math.ceil(b.innings / 2), mine = !S.prefs.mine || !S.follow.length || followsMatch(no), P = S.prefs;
  if (b.wicket && P.wk && mine) alertUser(`Wicket! ${b.score.runs}/${b.score.wickets}`, `${b.dismissed} is out`, `w${b.seq}`);
  if (P.ms && mine && b.runs > 0 && b.extraType !== 'wd') {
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
function settingsCard() {
  const sw = (k, label, hint) => { const id = `pf-${k}`; return h('label', { class: 'sw-row', for: id }, h('span', {}, h('b', {}, label), hint ? h('small', {}, hint) : null), h('input', { id, type: 'checkbox', role: 'switch', checked: S.prefs[k], onchange: (e) => setPref(k, e.target.checked) })); };
  const seg = (k, opts) => h('div', { class: 'seg', role: 'group' }, opts.map(([v, t]) => h('button', { type: 'button', class: 'seg-b', 'aria-pressed': String(S.prefs[k] === v), onclick: (e) => { setPref(k, v); e.currentTarget.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); } }, t)));
  return h('section', { class: 'card settings' }, h('div', { class: 'card-h' }, 'Alerts and display'),
    h('p', { class: 'fine', style: 'padding-top:12px' }, 'Turn on the bell on a match to get notifications. Wickets and match starts can arrive even when Krikbuzz is closed.'),
    sw('wk', 'Wickets'), sw('ms', 'Milestones', 'A batter reaching 25, 50 or 100'), sw('start', 'Match start'), sw('mine', 'Only my teams', S.follow.length ? 'Alerts for matches with a team you follow' : 'Follow a team first, from its page'), sw('sound', 'Sound and vibration', 'A buzz or beep on a wicket, four or six'),
    h('div', { class: 'set-h' }, 'Text size'), seg('text', [['normal', 'Normal'], ['large', 'Large']]));
}

/* ---------- router ---------- */
function parseRoute() {
  const [a, b, c] = location.hash.replace(/^#\/?/, '').split('/');
  if (a === 'match') return { name: 'match', tab: TABS.includes(b) ? b : 'live' };
  if (a === 'result' && Number(b) > 0) return { name: 'result', no: Number(b), tab: PAST_TABS.includes(c) ? c : 'scorecard' };
  if (a === 'event' && Number(b) > 0) return { name: 'event', no: Number(b), tab: c === 'tickets' ? 'tickets' : 'overview' };
  if (a === 'series' || a === 'stats') { const d = location.hash.split('/')[4]; return a === 'series' && b ? { name: 'series', slug: b, tab: c || 'overview', key: d } : { name: 'serieslist' }; }
  if (a === 'team' && b) return { name: 'team', slug: b };
  if (a === 'player' && b) { let n = b; try { n = decodeURIComponent(b); } catch {} return { name: 'player', who: n }; }
  if (a === 'signin') return { name: 'signin' };
  if (['news', 'tickets', 'ask', 'play', 'account'].includes(a)) return { name: a };
  return { name: 'home' };
}
function route(keepScroll = false) {
  S.route = parseRoute(); S.nav++; S.editing = false;
  const r = S.route, titles = { home: '', match: ' · Match centre', result: ' · Result', event: ' · Overview and tickets', account: ' · Account', news: ' · News', tickets: ' · Tickets', ask: ' · Ask AI', play: ' · Play', series: ' · Series', serieslist: ' · Series', signin: ' · Sign in', team: ' · Team', player: ' · Player' };
  document.title = `Krikbuzz${titles[r.name]}`;
  const top = ['home', 'news', 'tickets', 'ask', 'play'].includes(r.name), navOf = { signin: '', home: 'home', series: 'home', serieslist: 'home', team: 'home', player: 'home', match: 'home', result: 'home', event: 'tickets', news: 'news', tickets: 'tickets', ask: 'ask', play: 'play' }[r.name];
  document.querySelectorAll('.tabbar a').forEach((a) => (a.dataset.nav === navOf ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  $('#back').hidden = top; $('#alerts').hidden = r.name !== 'match'; $('#share').hidden = !['match', 'result', 'event', 'team', 'player', 'series'].includes(r.name);
  if (r.name === 'home') homeView(); else if (r.name === 'match') mountMatch(r.tab); else if (r.name === 'result') mountResult(r.no, r.tab); else if (r.name === 'event') mountEvent(r.no); else if (r.name === 'series') seriesView(r.slug, r.tab, r.key); else if (r.name === 'serieslist') seriesListView(); else if (r.name === 'team') teamView(r.slug); else if (r.name === 'player') playerView(r.who); else if (r.name === 'signin') signInView(); else if (r.name === 'news') newsView(); else if (r.name === 'tickets') ticketsView(); else if (r.name === 'ask') askView(); else if (r.name === 'play') playView(); else accountView();
  if (!keepScroll) { scrollTo(0, 0); $('#main').focus({ preventScroll: true }); }
}
$('#back').onclick = () => { if (history.length > 1) history.back(); else location.hash = '#/'; };
addEventListener('hashchange', () => route());

/* ---------- splash (name only), then a welcome page on the first visit ---------- */
const boot = $('#boot'), welcome = $('#welcome');
function enterApp() { sessionStorage.setItem('kb_boot', '1'); localStorage.setItem('kb_welcome', '1'); boot.classList.add('out'); welcome.classList.add('out'); setTimeout(() => { boot.remove(); welcome.remove(); }, 600); }
function showWelcome() { welcome.classList.remove('out'); boot.classList.add('out'); $('#wGo').focus({ preventScroll: true }); }
if (sessionStorage.getItem('kb_boot')) { boot.remove(); welcome.remove(); }
else {
  const first = !localStorage.getItem('kb_welcome'); let done = false;
  const next = () => { if (done) return; done = true; first ? showWelcome() : enterApp(); };
  setTimeout(next, 1700); boot.addEventListener('click', next); $('#wGo').onclick = enterApp;
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').then(() => S.alerts && syncPush()).catch(() => {}); // re-sent on every visit: the server may have been redeployed
$('#main').tabIndex = -1;
paintAuth(); paintAlerts(); route();
await Promise.all([load(), fetchResults()]); connect();
