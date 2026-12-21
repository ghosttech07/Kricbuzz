import { buildScorecard, creaseOf, TEAMS, battingTeam, fixtureOf, battingFirst, registerToss, registerBattingFirst } from '/shared/game.js';

const MATCH = 'demo';
const TABS = ['live', 'overview', 'scorecard', 'commentary', 'predict', 'leaderboard', 'chat', 'ask'];
const PAST_TABS = ['scorecard', 'commentary', 'overview'];
const EVENT_TABS = ['overview'];
const TAB_NAME = { overview: 'Overview', live: 'Live', scorecard: 'Scorecard', commentary: 'Commentary', predict: 'Predict', leaderboard: 'Leaderboard', chat: 'Chat', ask: 'Ask' };
const $ = (s) => document.querySelector(s);
const S = { m: null, inn: [], lastSeq: 0, token: localStorage.getItem('kb_token'), user: JSON.parse(localStorage.getItem('kb_user') || 'null'),
  route: { name: 'home' }, tab: 'live', nav: 0, filter: 'all', results: null, resErr: false, past: null, acct: null, editing: false,
  chat: [], board: null, preds: [], summary: null, pick: null,
  alerts: localStorage.getItem('kb_alerts') === '1', howto: localStorage.getItem('kb_howto') !== '1', loading: true, loadErr: null, fresh: 0, conn: 'wait' };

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
const foot = (items) => h('div', { class: 'mfoot' }, items.map(([t, href]) => h('a', { href }, t)));

/* ---------- home ---------- */
function howtoCard() {
  if (!S.howto) return null;
  const step = (n, b, t) => h('div', { class: 'step' }, h('i', {}, n), h('div', {}, h('b', {}, b), h('span', {}, t)));
  return h('details', { class: 'card howto' }, h('summary', { class: 'card-h' }, 'New here? How Krikbuzz Live works'), h('div', { class: 'card-b' },
    step('1', 'Pick a match', 'Live matches and results are listed below. Tap one to open it.'),
    step('2', 'Follow it ball by ball', 'Score, scorecard and commentary update the moment a ball is bowled.'),
    step('3', 'Predict the next over', 'Pick how many runs it will score. The right bucket earns 10 points.'),
    step('4', 'Chat and ask', 'Talk with other fans, or ask the match who is top scorer.')),
  h('div', { class: 'howto-actions' }, h('button', { class: 'btn primary', onclick: () => { S.howto = false; localStorage.setItem('kb_howto', '1'); homeView(); } }, 'Got it, hide this')));
}
const secHead = (t, note) => h('h2', { class: 'sec-h' }, t, note ? h('small', {}, note) : null);

function liveCard() {
  const m = S.m, c = sc();
  return h('article', { class: 'mcard' },
    h('a', { class: 'mcard-body', href: '#/match/live', 'aria-label': `${matchLabel(liveNo())}, live. Open match` },
      h('div', { class: 'match-meta' }, badgeEl('live'), h('span', { class: 'meta-line' }, `${matchLabel(liveNo())} · ${m.innings % 2 ? '1st' : '2nd'} inns`)),
      h('div', { class: 'teams' }, liveTeams(m, c)), venueLine(liveNo()), h('p', { class: 'status-line' }, liveStatus(m, c)), m.toss ? h('p', { class: 'toss-line' }, m.toss.text) : null),
    foot([['Live', '#/match/live'], ['Scorecard', '#/match/scorecard'], ['Commentary', '#/match/commentary'], ['Overview', '#/match/overview']]));
}
function resultCard(r) {
  return h('article', { class: 'mcard' },
    h('a', { class: 'mcard-body', href: `#/result/${r.matchNo}/scorecard`, 'aria-label': `${matchLabel(r.matchNo)}, ${r.result}. Open scorecard` },
      h('div', { class: 'match-meta' }, badgeEl('done'), h('span', { class: 'meta-line' }, matchLabel(r.matchNo))),
      h('div', { class: 'teams' }, resultTeams(r)), venueLine(r.matchNo), h('p', { class: 'status-line result' }, r.result)),
    foot([['Scorecard', `#/result/${r.matchNo}/scorecard`], ['Commentary', `#/result/${r.matchNo}/commentary`], ['Overview', `#/result/${r.matchNo}/overview`]]));
}
function upcomingCard(no) {
  const [a, b] = fixtureOf(no).teams; // who bats first is decided by the toss, so it is not shown yet
  return h('article', { class: 'mcard' }, h('a', { class: 'mcard-body', href: `#/event/${no}`, 'aria-label': `${matchLabel(no)}, upcoming. Open overview and tickets` },
    h('div', { class: 'match-meta' }, badgeEl('soon'), h('span', { class: 'meta-line' }, matchLabel(no))),
    h('div', { class: 'teams' }, teamRow(a, []), teamRow(b, [])), venueLine(no)),
    foot([['Overview & tickets', `#/event/${no}`]]));
}
const skel = () => h('div', { 'aria-busy': 'true', 'aria-label': 'Loading' }, h('div', { class: 'skeleton', style: 'height:160px' }), h('div', { class: 'skeleton', style: 'height:160px' }));
const errBox = (msg, retry) => h('div', { class: 'error', role: 'alert' }, msg, ' ', h('button', { class: 'btn', style: 'margin-left:8px', onclick: retry }, 'Try again'));

function homeView() {
  const v = $('#view'), f = S.filter;
  const chips = h('div', { class: 'chips-row', role: 'group', 'aria-label': 'Filter matches' }, [['all', 'All'], ['live', 'Live'], ['results', 'Results'], ['upcoming', 'Upcoming']].map(([k, t]) =>
    h('button', { class: 'fchip', type: 'button', 'aria-pressed': f === k, onclick: () => { S.filter = k; homeView(); } }, t)));
  v.replaceChildren(h('div', { class: 'home' }, howtoCard(), chips, h('p', { class: 'sim-note' }, 'Every match here is simulated for this demo. Teams and results are not real fixtures.'), h('div', { id: 'homeBody' })));
  renderHomeBody();
}
function renderHomeLive() { const s = $('#liveSlot'); if (s) s.replaceChildren(S.m ? liveCard() : S.loadErr ? errBox(`Couldn't load the live match: ${S.loadErr}`, load) : skel()); }
function renderHomeBody() {
  const body = $('#homeBody'); if (!body) return;
  const f = S.filter, parts = [];
  if (f === 'all' || f === 'live') parts.push(secHead('Live now'), h('div', { id: 'liveSlot' }));
  if (f === 'all' || f === 'results') {
    const all = S.results ?? [], list = f === 'all' ? all.slice(0, 5) : all.slice(0, 20);
    parts.push(secHead('Results', all.length ? `${all.length} played` : null),
      S.resErr && !S.results?.length ? errBox('Couldn’t load results.', fetchResults) : S.results === null ? skel()
      : list.length ? list.map(resultCard) : h('div', { class: 'card' }, h('div', { class: 'empty' }, 'No finished matches yet. The first result appears when the live match ends.')),
      f === 'all' && all.length > 5 ? h('button', { class: 'btn more', type: 'button', onclick: () => { S.filter = 'results'; homeView(); } }, `See all ${all.length} results`) : null);
  }
  if (f === 'all' || f === 'upcoming') parts.push(secHead('Upcoming'), S.m ? [1, 2, 3].map((k) => upcomingCard(liveNo() + k)) : skel());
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
  renderHomeLive();
  const wrap = $('#teams'), m = S.m; if (!wrap || S.route.name !== 'match' || !m) return;
  const card = sc(), bat = battingTeam(m.innings), t = card.total;
  $('#matchTitle').textContent = `${matchLabel(liveNo())} · ${m.innings % 2 ? '1st' : '2nd'} innings`;
  wrap.replaceChildren(...liveTeams(m, card)); $('#status').textContent = liveStatus(m, card); $('#toss').textContent = m.toss?.text ?? '';
  $('#srLive').textContent = `${bat.name} ${t.runs} for ${t.wickets}, ${t.overs} overs`;
}
function setBadge() {
  const b = $('#liveBadge'); if (b && S.route.name === 'match') { b.className = `badge ${S.conn === 'live' ? 'live' : 'wait'}`; b.lastElementChild.textContent = S.conn === 'live' ? 'LIVE' : S.conn === 'wait' ? 'Connecting' : 'Reconnecting'; }
  renderHomeLive();
}

/* ---------- upcoming match page, overview, tickets ---------- */
function mountEvent(no) {
  $('#view').replaceChildren(document.querySelector('#matchTpl').content.cloneNode(true));
  const [a, b] = fixtureOf(no).teams, badge = $('#liveBadge'); badge.className = 'badge soon'; badge.lastElementChild.textContent = 'UPCOMING';
  $('#matchTitle').textContent = matchLabel(no); $('#teams').replaceChildren(teamRow(a, []), teamRow(b, [])); $('#status').textContent = ''; $('.tabs-wrap').hidden = true;
  S.tab = 'overview'; renderPanel();
}
const money = (n) => `$${n.toLocaleString('en-US')}`;
async function overviewPanel(p, no) {
  const tok = S.nav, tab = S.tab, still = () => tok === S.nav && S.tab === tab && $('#panel') === p;
  p.append(skel());
  let ev; try { ev = await api(`/matches/${MATCH}/events/${no}`); } catch (e) { if (still()) p.replaceChildren(errBox(`Couldn't load the overview: ${e.message}`, () => { p.replaceChildren(); overviewPanel(p, no); })); return; }
  if (!still()) return;
  const v = ev.venue, row = (k, val) => h('div', { class: 'row' }, h('dt', {}, k), h('dd', {}, val));
  const state = { completed: 'Finished', live: 'Live now', upcoming: 'Upcoming' }[ev.status];
  p.replaceChildren(
    card('Venue', h('div', {}, h('div', { class: 'venue-hero' }, h('div', { class: 'venue-name' }, v.name), h('div', { class: 'venue-place' }, `${v.city}, ${v.country}`)),
      h('dl', { class: 'rows' }, row('Capacity', `${v.capacity.toLocaleString('en-US')} seats`), row('Pitch', v.pitch)))),
    card('Match info', h('dl', { class: 'rows' }, row('Competition', ev.competition), row('Match', `Match ${ev.matchNo}`), row('Status', state), row('Toss', ev.toss ? ev.toss.text : 'At the start of the match'), row('Format', 'Short demo match, 5 overs a side'))),
    ev.status === 'completed' ? card('Tickets', h('div', { class: 'empty' }, 'Booking is closed because this match has finished.')) : ticketCard(ev, p, no));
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
    catch (e) { msg.textContent = e.message; book.disabled = false; if (/seats/i.test(e.message)) overviewPanel(p, no); }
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
  renderMatch(); if (S.route.name === 'match') renderPanel();
  if (b.wicket) wicketAlert(b);
  if (gap) catchUp();
}
async function catchUp() { try { (await api(`/matches/${MATCH}/balls?since=${S.lastSeq}`)).balls.forEach(onBall); } catch {} }
async function refreshMatch() {
  try { const keep = S.m?.innings; S.m = await api(`/matches/${MATCH}`); learnOrder(S.m.matchNo, S.m.toss, S.m.battingFirst); if (keep && keep !== S.m.innings) S.inn = S.inn.filter((b) => b.innings === S.m.innings); renderMatch(); if (S.route.name === 'match') renderPanel(); } catch (e) { if (!S.m) S.loadErr = e.message; }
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
  renderHomeBody(); renderMatch(); if (S.route.name === 'match') renderPanel();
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
    else if (m.type === 'commentary') { const b = S.inn.find((x) => x.seq === m.seq); if (b) { b.commentary = m.text; S.fresh = 0; if (S.route.name === 'match') renderPanel(); } }
    else if (m.type === 'toss') { registerToss(m.matchNo, { winner: m.winner, decision: m.decision }); if (S.m && S.m.matchNo === m.matchNo) { S.m.toss = m; S.m.battingFirst = battingFirst(m.matchNo).name; renderMatch(); } }
    else if (m.type === 'chat') { if (!S.chat.some((c) => c.id === m.id)) { S.chat.push(m); if (S.route.name === 'match' && S.tab === 'chat') appendChat(m); } }
    else if (m.type === 'leaderboard') { S.board = m.entries; if (S.user) loadPreds(); if (S.route.name === 'match' && S.tab === 'leaderboard') renderPanel(); }
    else if (m.type === 'summary') { S.summary = m; toast(`Innings ${m.innings} summary is ready`); if (S.route.name === 'match' && S.tab === 'scorecard') renderPanel(); }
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
function renderPanel() {
  const p = $('#panel'); if (!p) return; p.replaceChildren();
  if (S.route.name === 'event') return overviewPanel(p, S.route.no);
  if (S.route.name === 'result') {
    if (S.tab === 'overview') return overviewPanel(p, S.route.no);
    if (!S.past) return p.append(skel());
    inningsSwitch(p); return (S.tab === 'commentary' ? commentaryList(p, S.past.balls[S.past.sel]) : scorecardCards(p, S.past.cards[S.past.sel], false));
  }
  if (S.loading) return p.append(h('div', { 'aria-busy': 'true', 'aria-label': 'Loading' }, h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' })));
  if (S.loadErr && !S.m) return p.append(errBox(`Couldn't load the match: ${S.loadErr}`, async () => { await load(); }));
  ({ overview: (q) => overviewPanel(q, liveNo()), live: livePanel, scorecard: scorecardPanel, commentary: (q) => commentaryList(q, S.inn), predict: predictPanel, leaderboard: boardPanel, chat: chatPanel, ask: askPanel })[S.tab](p);
}
const card = (title, body, link) => h('section', { class: 'card' }, title ? h('div', { class: 'card-h' }, h('span', {}, title), link) : null, body);
const th = (...c) => h('tr', {}, c.map((x) => h('th', {}, x)));

function commentaryRow(b) {
  return h('article', { class: `c-row${b.seq === S.fresh ? ' fresh' : ''}` }, h('div', { class: 'c-ball' }, `${b.over}.${b.ball}`, ballEl(b)),
    h('p', { class: 'c-text' }, b.commentary, h('small', {}, `${b.bowler} to ${b.batter}`)));
}

function livePanel(p) {
  const c = sc();
  const crease = c.batting.filter((b) => b.atCrease);
  p.append(card(null, h('table', {}, h('thead', {}, th('Batter', 'R', 'B', '4s', '6s', 'SR')), h('tbody', {}, crease.length ? crease.map((b) => h('tr', {}, h('td', { class: 'name' }, b.name + (b.onStrike ? ' *' : '')), h('td', { class: 'strong' }, b.runs), h('td', {}, b.balls), h('td', {}, b.fours), h('td', {}, b.sixes), h('td', {}, b.strikeRate.toFixed(2)))) : h('tr', {}, h('td', { colspan: 6, class: 'empty' }, 'Waiting for the innings to start'))))));

  const lastBall = S.inn.at(-1), names = [];
  for (const b of [...S.inn].reverse()) { if (!names.includes(b.bowler)) names.push(b.bowler); if (names.length === 2) break; }
  p.append(card(null, h('table', {}, h('thead', {}, th('Bowler', 'O', 'R', 'W', 'Econ')), h('tbody', {}, names.length ? names.map((n) => { const x = c.bowling.find((y) => y.name === n); return h('tr', {}, h('td', { class: 'name' }, n + (n === lastBall.bowler ? ' *' : '')), h('td', {}, x.overs), h('td', {}, x.runs), h('td', { class: 'strong' }, x.wickets), h('td', {}, x.economy.toFixed(2))); }) : h('tr', {}, h('td', { colspan: 5, class: 'empty' }, 'No balls bowled yet'))))));

  const over = lastBall ? S.inn.filter((b) => b.over === lastBall.over) : [];
  const slots = Array.from({ length: lastBall ? Math.max(0, 6 - over.filter((b) => b.legal).length) : 6 }, () => h('span', { class: 'ball slot', 'aria-hidden': 'true' }, '·'));
  p.append(card(lastBall ? `Over ${lastBall.over + 1}` : 'This over', h('div', { class: 'card-b' }, h('div', { class: 'balls' }, over.map(ballEl), slots), lastBall ? h('p', { class: 'over-total' }, `${plural(over.reduce((a, b) => a + b.total, 0), 'run')} in this over`) : null)));

  const recent = [...S.inn].reverse().slice(0, 5);
  p.append(card('Latest commentary', recent.length ? h('div', {}, recent.map(commentaryRow)) : h('div', { class: 'empty' }, 'Commentary appears with the first ball.'), h('button', { class: 'link', onclick: () => go('commentary') }, 'Full commentary')));
}

function scorecardPanel(p) {
  if (S.summary && S.summary.innings === S.m.innings - 1) p.append(card(`Innings ${S.summary.innings} summary`, h('div', { class: 'card-b' }, h('p', { style: 'margin:0 0 8px' }, S.summary.summary), h('ul', { style: 'margin:0;padding-left:20px' }, S.summary.highlights.map((x) => h('li', {}, x))))));
  scorecardCards(p, sc());
}
function scorecardCards(p, c, live = true) {
  const t = c.total;
  p.append(card(`${c.battingTeam} · ${c.innings % 2 === 0 ? '2nd' : '1st'} innings`, h('div', {},
    h('table', {}, h('thead', {}, th('Batter', 'R', 'B', '4s', '6s', 'SR')), h('tbody', {},
      c.batting.map((b) => h('tr', {}, h('td', { class: 'name' }, b.name + (live && b.onStrike ? ' *' : ''), h('span', { class: 'how' }, b.out ? b.how : 'not out')), h('td', { class: 'strong' }, b.runs), h('td', {}, b.balls), h('td', {}, b.fours), h('td', {}, b.sixes), h('td', {}, b.strikeRate.toFixed(2)))),
      h('tr', {}, h('td', { colspan: 6, class: 'name' }, `Extras  ${c.extras.total}`, h('span', { class: 'how' }, `${plural(c.extras.wides, 'wide')}, ${plural(c.extras.noBalls, 'no-ball')}`))),
      h('tr', { class: 'total' }, h('td', { colspan: 6 }, `Total  ${t.runs}/${t.wickets}  (${t.overs} overs, RR ${Number(t.runRate).toFixed(2)})`)))),
    c.yetToBat.length ? h('p', { class: 'note' }, h('b', {}, 'Yet to bat  '), c.yetToBat.join(', ')) : null,
    c.fallOfWickets.length ? h('p', { class: 'note' }, h('b', {}, 'Fall of wickets  '), c.fallOfWickets.map((f) => `${f.runs}-${f.wicket} (${f.batter}, ${f.over} ov)`).join(', ')) : null)));
  p.append(card(`${c.bowlingTeam} bowling`, h('table', {}, h('thead', {}, th('Bowler', 'O', 'R', 'W', 'Econ')), h('tbody', {}, c.bowling.length ? c.bowling.map((x) => h('tr', {}, h('td', { class: 'name' }, x.name), h('td', {}, x.overs), h('td', {}, x.runs), h('td', { class: 'strong' }, x.wickets), h('td', {}, x.economy.toFixed(2)))) : h('tr', {}, h('td', { colspan: 5, class: 'empty' }, 'No balls bowled yet'))))));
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
  for (const [bk, tag] of [['0-5', 'A quiet over'], ['6-10', 'A decent over'], ['11+', 'A big over']]) opts.append(h('button', { class: 'opt', type: 'button', role: 'radio', 'aria-checked': mine ? mine.bucket === bk : S.pick === bk, disabled: !!mine, onclick: () => { S.pick = bk; renderPanel(); } }, h('div', {}, h('b', {}, `${bk} runs`), h('br'), h('span', {}, tag))));
  const btn = h('button', { class: 'btn primary block', disabled: S.user ? !S.pick || !!mine : false, onclick: async () => {
    if (!S.user) return openAuth();
    btn.disabled = true;
    try { await api(`/matches/${MATCH}/predictions`, { method: 'POST', body: { innings: m.innings, over: m.nextOver, bucket: S.pick } }); toast('Prediction locked in'); await loadPreds(); }
    catch (e) { msg.textContent = e.status === 409 ? 'Too late, or you already predicted this over.' : e.message; btn.disabled = false; }
  } }, S.user ? 'Lock my prediction' : 'Sign in to predict');
  p.append(card(`Over ${m.nextOver + 1} · ${c.name} batting`, h('div', { class: 'card-b' }, opts, h('div', { class: 'pts' }, h('span', {}, h('b', {}, '+10'), ' right bucket'), h('span', {}, h('b', {}, '+3'), ' neighbouring bucket')), btn, msg)));
  if (S.user) p.append(card('Your predictions', S.preds.length ? h('table', {}, h('thead', {}, th('Over', 'Pick', 'Result')), h('tbody', {}, S.preds.slice(0, 8).map((x) => h('tr', {}, h('td', {}, `Over ${x.over + 1}`), h('td', {}, x.bucket), h('td', {}, x.scored ? h('span', { class: `pill ${x.points === 10 ? 'win' : x.points ? 'near' : ''}` }, `+${x.points}`) : h('span', { class: 'pill' }, 'Pending')))))) : h('div', { class: 'empty' }, 'No predictions yet. Make your first one above.')));
}
async function loadPreds() { if (!S.user) return; try { S.preds = (await api(`/matches/${MATCH}/predictions/me`)).predictions; if (S.route.name === 'match' && S.tab === 'predict') renderPanel(); } catch {} }

function boardPanel(p) {
  p.append(h('p', { class: 'p-lead' }, 'Fans ranked by prediction points in this match.'));
  if (!S.board) return p.append(h('div', { class: 'skeleton' }));
  if (!S.board.length) return p.append(card(null, h('div', { class: 'empty' }, 'No predictions yet. Be the first on the board.')));
  p.append(card('Top fans', h('div', {}, S.board.map((e) => h('div', { class: `lb${S.user && e.userId === S.user.id ? ' me' : ''}` }, h('span', { class: 'rank' }, e.rank), h('span', { class: 'av' }, initial(e.name)), h('div', { class: 'nm' }, e.name + (S.user && e.userId === S.user.id ? ' (you)' : ''), h('small', {}, plural(e.predictions, 'prediction'))), h('span', { class: 'pt' }, e.points))))));
}
async function loadBoard() { try { S.board = (await api(`/matches/${MATCH}/leaderboard`)).leaderboard; } catch { S.board = []; } if (S.route.name === 'match' && S.tab === 'leaderboard') renderPanel(); }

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
  const out = h('div', { role: 'status', 'aria-live': 'polite' });
  const input = h('input', { id: 'askIn', maxlength: '300', placeholder: 'Ask about this match', 'aria-label': 'Question about the match' });
  async function ask(q) {
    q = (q ?? input.value).trim(); if (!q) return; input.value = q; out.replaceChildren(h('div', { class: 'skeleton' }));
    try { const r = await api(`/matches/${MATCH}/ask`, { method: 'POST', body: { question: q } });
      out.replaceChildren(h('div', { class: `answer${r.grounded ? '' : ' refused'}` }, r.answer, h('small', {}, r.grounded ? `Answered from the recorded match data${r.source === 'llm' ? ' (AI, checked against the data)' : ''}` : 'The match data cannot answer this')));
      if ('speechSynthesis' in window && S.voice) speechSynthesis.speak(new SpeechSynthesisUtterance(r.answer)); }
    catch (e) { out.replaceChildren(h('div', { class: 'error', role: 'alert' }, e.message)); }
  }
  const mic = Rec ? h('button', { class: 'mic', type: 'button', 'aria-label': 'Ask by voice', onclick: () => { const r = new Rec(); r.lang = 'en-IN'; S.voice = true; r.onresult = (e) => ask(e.results[0][0].transcript); r.onerror = () => toast('Voice input is unavailable'); r.start(); toast('Listening'); } }, icon('mic')) : null;
  p.append(h('p', { class: 'p-lead' }, 'Ask a question and get an answer straight from the recorded balls. If the data can’t answer, it will say so.'),
    card(null, h('div', { class: 'card-b' }, h('form', { class: 'ask-form', onsubmit: (e) => { e.preventDefault(); ask(); } }, input, mic, h('button', { class: 'btn primary', type: 'submit' }, 'Ask')),
      h('div', { class: 'chips' }, ['Who is the top scorer?', 'What is the score?', 'Who is the best bowler?', 'How many sixes?', 'Who got out last?'].map((q) => h('button', { type: 'button', onclick: () => ask(q) }, q))), out)));
}

/* ---------- account ---------- */
async function accountView() {
  const v = $('#view'), tok = S.nav;
  if (!S.user) {
    const perk = (t) => h('li', {}, h('i', {}, '✓'), h('span', {}, t));
    return v.replaceChildren(h('div', { class: 'acc' }, h('section', { class: 'card' }, h('div', { class: 'card-b' },
      h('h1', { style: 'margin:0;font-size:20px' }, 'Your Krikbuzz account'), h('p', { class: 'p-lead', style: 'margin:4px 0 0' }, 'Create a free account or sign in to:'),
      h('ul', { class: 'perks' }, perk('Predict the next over and earn points'), perk('Climb the match leaderboard'), perk('Chat with other fans live')),
      h('div', { class: 'acc-actions', style: 'padding:0' }, h('button', { class: 'btn primary', onclick: () => openAuth('login') }, 'Sign in'), h('button', { class: 'btn', onclick: () => openAuth('signup') }, 'Create account'))))));
  }
  if (!S.tickets) { try { S.tickets = (await api('/me/tickets')).tickets; } catch { S.tickets = []; } }
  const draw = () => {
    const u = S.acct?.user ?? S.user, st = S.acct?.stats;
    const rows = h('dl', { class: 'rows' }, [['Name', u.name], ['Email', u.email], ['Mobile', u.phone || 'Not added'], ['Member since', u.createdAt ? since(u.createdAt) : '—']].map(([k, val]) => h('div', { class: 'row' }, h('dt', {}, k), h('dd', {}, val))));
    const form = () => {
      const name = h('input', { id: 'eName', value: u.name, maxlength: '50', autocomplete: 'name' }), phone = h('input', { id: 'ePhone', value: u.phone || '', type: 'tel', inputmode: 'tel', maxlength: '20', autocomplete: 'tel', placeholder: '+91 98765 43210' });
      const err = h('p', { class: 'error', role: 'alert', hidden: true });
      return h('form', { class: 'acc-form', onsubmit: async (e) => {
        e.preventDefault(); err.hidden = true;
        try { const r = await api('/me', { method: 'PATCH', body: { name: name.value, phone: phone.value } }); S.acct = r; S.user = r.user; localStorage.setItem('kb_user', JSON.stringify(r.user)); S.editing = false; paintAuth(); toast('Profile updated'); draw(); }
        catch (x) { err.textContent = x.message; err.hidden = false; }
      } }, h('label', {}, 'Name', name), h('label', {}, 'Mobile number (optional)', phone), err,
        h('div', { class: 'dlg-actions' }, h('button', { class: 'btn primary', type: 'submit' }, 'Save'), h('button', { class: 'btn quiet', type: 'button', onclick: () => { S.editing = false; draw(); } }, 'Cancel')));
    };
    if (tok !== S.nav) return;
    v.replaceChildren(h('div', { class: 'acc' },
      h('section', { class: 'card' }, h('div', { class: 'acc-head' }, h('span', { class: 'acc-av', 'aria-hidden': 'true' }, initial(u.name)), h('div', { style: 'min-width:0' }, h('h1', { class: 'acc-name', style: 'margin:0' }, u.name), h('div', { class: 'acc-mail' }, u.email), h('span', { class: 'pillrole' }, u.role === 'admin' ? 'Admin' : 'Fan')))),
      h('section', { class: 'card' }, h('div', { class: 'card-h' }, h('span', {}, 'Your details'), S.editing ? null : h('button', { class: 'link', onclick: () => { S.editing = true; draw(); $('#eName')?.focus(); } }, 'Edit')), S.editing ? form() : rows),
      h('section', { class: 'card' }, h('div', { class: 'card-h' }, 'Your prediction record'), st ? h('div', { class: 'stats' }, [['Predictions', st.predictions], ['Points', st.points], ['Exact', st.exact]].map(([k, n]) => h('div', { class: 'stat' }, h('b', {}, n), h('span', {}, k)))) : h('div', { class: 'skeleton', style: 'margin:12px' })),
      h('section', { class: 'card' }, h('div', { class: 'card-h' }, 'Your tickets'), S.tickets.length ? S.tickets.map((t) => h('div', { class: 'tk-item' }, h('div', {}, h('b', {}, t.teams.join(' v ')), h('div', { class: 'p-lead', style: 'margin:2px 0 0' }, `${t.venue.name}, ${t.venue.city}`), h('div', { class: 'p-lead', style: 'margin:2px 0 0' }, `${t.qty} × ${t.standName} · ${money(t.total)}`)), h('span', { class: 'tk-code' }, t.ref))) : h('div', { class: 'empty' }, 'No tickets yet. Open an upcoming match and choose Overview & tickets.')),
      h('div', { class: 'acc-actions', style: 'padding:0' }, h('button', { class: 'btn', onclick: signOut }, 'Sign out'))));
  };
  draw();
  try { S.acct = await api('/me'); if (tok === S.nav && !S.editing) draw(); } catch (e) { if (e.status === 401) signOut(); }
}

/* ---------- auth ---------- */
let mode = 'login';
function openAuth(m = 'login') { setMode(m === 'signup' ? 'signup' : 'login'); $('#authErr').hidden = true; $('#authDlg').showModal(); $('#aEmail').focus(); }
function setMode(m) {
  mode = m; $('#authTitle').textContent = m === 'login' ? 'Sign in' : 'Create account'; $('#authGo').textContent = m === 'login' ? 'Sign in' : 'Sign up';
  $('#authSwap').textContent = m === 'login' ? 'Create account' : 'I have an account'; $('#nameRow').hidden = m === 'login'; $('#phoneRow').hidden = m === 'login';
  $('#aPass').autocomplete = m === 'login' ? 'current-password' : 'new-password';
}
$('#authSwap').onclick = () => setMode(mode === 'login' ? 'signup' : 'login');
$('#authClose').onclick = () => $('#authDlg').close();
$('#authForm').addEventListener('submit', async (e) => {
  e.preventDefault(); const err = $('#authErr'); err.hidden = true;
  try {
    const body = { email: $('#aEmail').value, password: $('#aPass').value };
    if (mode === 'signup') { body.name = $('#aName').value; if ($('#aPhone').value.trim()) body.phone = $('#aPhone').value; }
    const r = await api(`/auth/${mode}`, { method: 'POST', body });
    S.token = r.token; S.user = r.user; S.acct = null; localStorage.setItem('kb_token', r.token); localStorage.setItem('kb_user', JSON.stringify(r.user));
    $('#authDlg').close(); $('#authForm').reset(); paintAuth(); toast(`Welcome, ${r.user.name}`); loadPreds(); route(true);
  } catch (x) { err.textContent = x.message; err.hidden = false; }
});
function paintAuth() {
  const a = $('#acct'); a.replaceChildren(); a.className = 'acct'; a.onclick = null;
  if (S.user) { a.setAttribute('aria-label', `Account: ${S.user.name}`); a.href = '#/account'; a.append(h('span', { class: 'av-sm' }, initial(S.user.name))); }
  else { a.setAttribute('aria-label', 'Sign in'); a.href = '#/account'; a.classList.add('signin'); a.append('Sign in'); a.onclick = (e) => { e.preventDefault(); openAuth('login'); }; }
}
function signOut() { S.token = S.user = S.acct = S.tickets = null; S.preds = []; S.editing = false; localStorage.removeItem('kb_token'); localStorage.removeItem('kb_user'); paintAuth(); toast('Signed out'); if (S.route.name === 'account') accountView(); else route(true); }

/* ---------- wicket alerts ---------- */
function paintAlerts() { $('#alerts').setAttribute('aria-pressed', S.alerts); }
$('#alerts').onclick = async () => {
  if (!S.alerts && 'Notification' in window && Notification.permission !== 'granted') { if ((await Notification.requestPermission()) !== 'granted') return toast('Notifications are blocked in your browser'); }
  S.alerts = !S.alerts; localStorage.setItem('kb_alerts', S.alerts ? '1' : '0'); paintAlerts(); toast(S.alerts ? 'Wicket alerts are on' : 'Wicket alerts are off');
};
async function wicketAlert(b) {
  toast(`Wicket! ${b.dismissed} is out`);
  if (!S.alerts || !('Notification' in window) || Notification.permission !== 'granted') return;
  const o = { body: b.commentary, tag: `w${b.seq}` };
  try { (await navigator.serviceWorker?.ready)?.showNotification(`Wicket! ${b.score.runs}/${b.score.wickets}`, o); } catch { new Notification(`Wicket! ${b.score.runs}/${b.score.wickets}`, o); }
}

/* ---------- router ---------- */
function parseRoute() {
  const [a, b, c] = location.hash.replace(/^#\/?/, '').split('/');
  if (a === 'match') return { name: 'match', tab: TABS.includes(b) ? b : 'live' };
  if (a === 'result' && Number(b) > 0) return { name: 'result', no: Number(b), tab: PAST_TABS.includes(c) ? c : 'scorecard' };
  if (a === 'event' && Number(b) > 0) return { name: 'event', no: Number(b), tab: 'overview' };
  if (a === 'account') return { name: 'account' };
  return { name: 'home' };
}
function route(keepScroll = false) {
  S.route = parseRoute(); S.nav++; S.editing = false;
  const r = S.route, titles = { home: '', match: ' · Match centre', result: ' · Result', event: ' · Overview and tickets', account: ' · Account' };
  document.title = `Krikbuzz Live${titles[r.name]}`;
  $('#back').hidden = r.name === 'home'; $('#alerts').hidden = r.name !== 'match';
  if (r.name === 'home') homeView(); else if (r.name === 'match') mountMatch(r.tab); else if (r.name === 'result') mountResult(r.no, r.tab); else if (r.name === 'event') mountEvent(r.no); else accountView();
  if (!keepScroll) { scrollTo(0, 0); $('#main').focus({ preventScroll: true }); }
}
$('#back').onclick = () => { location.hash = '#/'; };
addEventListener('hashchange', () => route());

/* ---------- splash + boot ---------- */
const splash = $('#splash');
const finishIntro = () => { localStorage.setItem('kb_intro', '1'); sessionStorage.setItem('kb_splash', '1'); splash.classList.add('out'); setTimeout(() => splash.remove(), 400); };
if (sessionStorage.getItem('kb_splash')) splash.remove();
else if (localStorage.getItem('kb_intro')) { // returning visitor: just the logo for a moment
  splash.classList.add('brief'); sessionStorage.setItem('kb_splash', '1'); setTimeout(() => { splash.classList.add('out'); setTimeout(() => splash.remove(), 400); }, 1100);
} else { // first visit: three short slides
  let at = 0; const slides = [...splash.querySelectorAll('.ob-slide')], dots = [...splash.querySelectorAll('.ob-dots i')], next = $('#obNext');
  const show = (i) => { at = i; slides.forEach((s, k) => { s.hidden = k !== i; }); dots.forEach((d, k) => d.classList.toggle('on', k === i)); next.textContent = i === slides.length - 1 ? 'Get started' : 'Continue'; };
  next.onclick = () => (at < slides.length - 1 ? show(at + 1) : finishIntro());
  $('#obSkip').onclick = finishIntro; next.focus();
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
$('#main').tabIndex = -1;
paintAuth(); paintAlerts(); route();
await Promise.all([load(), fetchResults()]); connect();
