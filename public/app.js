import { buildScorecard, creaseOf, TEAMS, battingTeam } from '/shared/game.js';

const MATCH = 'demo';
const TABS = ['live', 'scorecard', 'commentary', 'predict', 'leaderboard', 'chat', 'ask'];
const $ = (s) => document.querySelector(s);
const S = { m: null, inn: [], lastSeq: 0, token: localStorage.getItem('kb_token'), user: JSON.parse(localStorage.getItem('kb_user') || 'null'),
  tab: TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'live', chat: [], board: null, preds: [], summary: null, pick: null,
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
const sc = () => (S.m ? buildScorecard(S.inn, S.m.innings, creaseOf(S.inn, S.m.innings)) : null);

/* ---------- match card (Google / ESPN style: two team rows + one status sentence) ---------- */
function renderMatch() {
  const m = S.m; if (!m) return;
  const card = sc(), bat = battingTeam(m.innings), t = card.total;
  const matchNo = Math.ceil(m.innings / 2), first = m.innings % 2 === 1;
  $('#matchTitle').textContent = `Demo T${m.oversLimit} · Match ${matchNo} · ${first ? '1st' : '2nd'} innings`;
  const wrap = $('#teams'); wrap.replaceChildren();
  for (const team of TEAMS) {
    const on = team.name === bat.name;
    const right = on ? [`${t.runs}/${t.wickets}`, h('small', {}, `(${t.overs})`)] : (m.target != null ? [String(m.target - 1), h('small', {}, '1st inns')] : [h('small', {}, 'Yet to bat')]);
    wrap.append(h('div', { class: `team${on ? '' : ' off'}` }, h('span', { class: 'crest', 'aria-hidden': 'true' }, team.short), h('span', { class: 'tname' }, team.name), h('span', { class: 'tscore' }, right)));
  }
  const left = Math.max(0, m.oversLimit * 6 - t.legalBalls);
  $('#status').textContent = m.target != null ? `${bat.name} need ${Math.max(0, m.target - t.runs)} runs from ${plural(left, 'ball')}` : `${bat.name} are batting · Run rate ${Number(t.runRate).toFixed(2)}`;
  $('#srLive').textContent = `${bat.name} ${t.runs} for ${t.wickets}, ${t.overs} overs`;
}
function setBadge() {
  const b = $('#liveBadge'); b.className = `badge ${S.conn === 'live' ? 'live' : 'wait'}`;
  b.lastElementChild.textContent = S.conn === 'live' ? 'LIVE' : S.conn === 'wait' ? 'Connecting' : 'Reconnecting';
}

/* ---------- data flow ---------- */
function onBall(b) {
  if (b.seq <= S.lastSeq) return;
  const gap = b.seq > S.lastSeq + 1 && S.lastSeq > 0;
  S.lastSeq = b.seq; S.fresh = b.seq;
  const m = S.m;
  if (m) {
    if (b.innings > m.innings) { m.innings = b.innings; m.target = b.target; S.inn = []; S.summary = null; S.pick = null; refreshMatch(); }
    if (b.innings === m.innings && !S.inn.some((x) => x.seq === b.seq)) S.inn.push(b);
    S.inn.sort((a, c) => a.seq - c.seq);
    m.score = b.score; if (m.nextOver != null && m.nextOver <= b.over) m.nextOver = b.over + 1 < m.oversLimit ? b.over + 1 : null;
    if (b.score.legalBalls >= m.oversLimit * 6 || b.score.wickets >= 10 || (b.target != null && b.score.runs >= b.target)) setTimeout(refreshMatch, 400 + Math.random() * 1200);
  }
  renderMatch(); renderPanel();
  if (b.wicket) wicketAlert(b);
  if (gap) catchUp();
}
async function catchUp() { try { (await api(`/matches/${MATCH}/balls?since=${S.lastSeq}`)).balls.forEach(onBall); } catch {} }
async function refreshMatch() {
  try { const keep = S.m?.innings; S.m = await api(`/matches/${MATCH}`); if (keep && keep !== S.m.innings) { S.inn = S.inn.filter((b) => b.innings === S.m.innings); } renderMatch(); renderPanel(); } catch (e) { if (!S.m) S.loadErr = e.message; }
}
async function load() {
  S.loading = true; renderPanel();
  try {
    S.m = await api(`/matches/${MATCH}`);
    const r = await api(`/matches/${MATCH}/balls?since=${S.m.inningsStartSeq - 1}`);
    S.inn = r.balls.filter((b) => b.innings === S.m.innings); S.lastSeq = r.lastSeq; S.loadErr = null; $('#scoreErr').hidden = true;
  } catch (e) { S.loadErr = e.message; $('#scoreErr').textContent = `Couldn't load the match: ${e.message}`; $('#scoreErr').hidden = false; }
  S.loading = false; S.fresh = 0; renderMatch(); renderPanel();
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
    else if (m.type === 'commentary') { const b = S.inn.find((x) => x.seq === m.seq); if (b) { b.commentary = m.text; S.fresh = 0; renderPanel(); } }
    else if (m.type === 'chat') { if (!S.chat.some((c) => c.id === m.id)) { S.chat.push(m); if (S.tab === 'chat') appendChat(m); } }
    else if (m.type === 'leaderboard') { S.board = m.entries; if (S.user) loadPreds(); if (S.tab === 'leaderboard') renderPanel(); }
    else if (m.type === 'summary') { S.summary = m; toast(`Innings ${m.innings} summary is ready`); if (S.tab === 'scorecard') renderPanel(); }
  };
  ws.onclose = () => { S.conn = 'bad'; setBadge(); timer = setTimeout(connect, Math.min(8000, 500 * 2 ** retry++) + Math.random() * 300); };
  ws.onerror = () => ws.close();
}
addEventListener('online', () => { retry = 0; connect(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && (!ws || ws.readyState > 1)) connect(); });

/* ---------- tabs ---------- */
function selectTab(t, { focus = false, push = true } = {}) {
  S.tab = t; if (push) history.replaceState(null, '', `#${t}`);
  document.querySelectorAll('[role=tab]').forEach((b) => { const on = b.dataset.tab === t; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; if (on) { b.scrollIntoView({ inline: 'center', block: 'nearest' }); if (focus) b.focus(); } });
  $('#panel').setAttribute('aria-labelledby', `t-${t}`);
  if (t === 'leaderboard') loadBoard(); if (t === 'chat') loadChat(); if (t === 'predict' && S.user) loadPreds();
  renderPanel();
}
const go = (t) => { selectTab(t); scrollTo({ top: $('.tabs-wrap').offsetTop - 56 }); };
document.querySelectorAll('[role=tab]').forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));
$('.tabs').addEventListener('keydown', (e) => {
  const i = TABS.indexOf(S.tab); let n = null;
  if (e.key === 'ArrowRight') n = (i + 1) % TABS.length; else if (e.key === 'ArrowLeft') n = (i + TABS.length - 1) % TABS.length; else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = TABS.length - 1;
  if (n != null) { e.preventDefault(); selectTab(TABS[n], { focus: true }); }
});

/* ---------- panels ---------- */
function renderPanel() {
  const p = $('#panel'); p.replaceChildren();
  if (S.loading) return p.append(h('div', { 'aria-busy': 'true', 'aria-label': 'Loading' }, h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' })));
  if (S.loadErr && !S.m) return p.append(h('div', { class: 'error', role: 'alert' }, `Couldn't load the match: ${S.loadErr} `, h('button', { class: 'btn', style: 'margin-left:8px', onclick: load }, 'Try again')));
  ({ live: livePanel, scorecard: scorecardPanel, commentary: commentaryPanel, predict: predictPanel, leaderboard: boardPanel, chat: chatPanel, ask: askPanel })[S.tab](p);
}
const card = (title, body, link) => h('section', { class: 'card' }, title ? h('div', { class: 'card-h' }, h('span', {}, title), link) : null, body);
const th = (...c) => h('tr', {}, c.map((x) => h('th', {}, x)));

function commentaryRow(b) {
  return h('article', { class: `c-row${b.seq === S.fresh ? ' fresh' : ''}` }, h('div', { class: 'c-ball' }, `${b.over}.${b.ball}`, ballEl(b)),
    h('p', { class: 'c-text' }, b.commentary, h('small', {}, `${b.bowler} to ${b.batter}`)));
}

function livePanel(p) {
  const c = sc();
  if (S.howto) p.append(h('section', { class: 'card howto' }, h('div', { class: 'card-h' }, 'How Krikbuzz Live works'), h('div', { class: 'card-b' },
    h('div', { class: 'step' }, h('i', {}, '1'), h('div', {}, h('b', {}, 'Follow the match'), h('span', {}, 'Every ball appears here the moment it is bowled.'))),
    h('div', { class: 'step' }, h('i', {}, '2'), h('div', {}, h('b', {}, 'Predict the next over'), h('span', {}, 'Pick how many runs it will score. The right bucket earns 10 points.'))),
    h('div', { class: 'step' }, h('i', {}, '3'), h('div', {}, h('b', {}, 'Chat with other fans'), h('span', {}, 'Share the excitement in the live chat.'))),
    h('div', { class: 'step' }, h('i', {}, '4'), h('div', {}, h('b', {}, 'Ask the match'), h('span', {}, 'Ask who is top scorer, the run rate and more.')))),
    h('div', { class: 'howto-actions' }, h('button', { class: 'btn primary', onclick: () => { S.howto = false; localStorage.setItem('kb_howto', '1'); renderPanel(); } }, 'Got it'))));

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
  const c = sc(), t = c.total;
  if (S.summary && S.summary.innings === S.m.innings - 1) p.append(card(`Innings ${S.summary.innings} summary`, h('div', { class: 'card-b' }, h('p', { style: 'margin:0 0 8px' }, S.summary.summary), h('ul', { style: 'margin:0;padding-left:20px' }, S.summary.highlights.map((x) => h('li', {}, x))))));
  p.append(card(`${c.battingTeam} · ${c.innings % 2 === 0 ? '2nd' : '1st'} innings`, h('div', {},
    h('table', {}, h('thead', {}, th('Batter', 'R', 'B', '4s', '6s', 'SR')), h('tbody', {},
      c.batting.map((b) => h('tr', {}, h('td', { class: 'name' }, b.name + (b.onStrike ? ' *' : ''), h('span', { class: 'how' }, b.out ? b.how : 'not out')), h('td', { class: 'strong' }, b.runs), h('td', {}, b.balls), h('td', {}, b.fours), h('td', {}, b.sixes), h('td', {}, b.strikeRate.toFixed(2)))),
      h('tr', {}, h('td', { colspan: 6, class: 'name' }, `Extras  ${c.extras.total}`, h('span', { class: 'how' }, `${plural(c.extras.wides, 'wide')}, ${plural(c.extras.noBalls, 'no-ball')}`))),
      h('tr', { class: 'total' }, h('td', { colspan: 6 }, `Total  ${t.runs}/${t.wickets}  (${t.overs} overs, RR ${Number(t.runRate).toFixed(2)})`)))),
    c.yetToBat.length ? h('p', { class: 'note' }, h('b', {}, 'Yet to bat  '), c.yetToBat.join(', ')) : null,
    c.fallOfWickets.length ? h('p', { class: 'note' }, h('b', {}, 'Fall of wickets  '), c.fallOfWickets.map((f) => `${f.runs}-${f.wicket} (${f.batter}, ${f.over} ov)`).join(', ')) : null)));
  p.append(card(`${c.bowlingTeam} bowling`, h('table', {}, h('thead', {}, th('Bowler', 'O', 'R', 'W', 'Econ')), h('tbody', {}, c.bowling.length ? c.bowling.map((x) => h('tr', {}, h('td', { class: 'name' }, x.name), h('td', {}, x.overs), h('td', {}, x.runs), h('td', { class: 'strong' }, x.wickets), h('td', {}, x.economy.toFixed(2)))) : h('tr', {}, h('td', { colspan: 5, class: 'empty' }, 'No balls bowled yet'))))));
}

function commentaryPanel(p) {
  if (!S.inn.length) return p.append(card(null, h('div', { class: 'empty' }, 'Commentary appears with the first ball.')));
  const groups = new Map();
  for (const b of S.inn) { if (!groups.has(b.over)) groups.set(b.over, []); groups.get(b.over).push(b); }
  for (const over of [...groups.keys()].reverse()) {
    const bs = groups.get(over), done = bs.filter((b) => b.legal).length >= 6, runs = bs.reduce((a, b) => a + b.total, 0), end = bs.at(-1).score;
    p.append(h('section', { class: 'card' }, h('div', { class: 'c-over' }, h('span', {}, `Over ${over + 1}${done ? '' : ' (in progress)'}`), h('span', {}, `${plural(runs, 'run')} · ${end.runs}/${end.wickets}`)), h('div', {}, [...bs].reverse().map(commentaryRow))));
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
async function loadPreds() { if (!S.user) return; try { S.preds = (await api(`/matches/${MATCH}/predictions/me`)).predictions; if (S.tab === 'predict') renderPanel(); } catch {} }

function boardPanel(p) {
  p.append(h('p', { class: 'p-lead' }, 'Fans ranked by prediction points in this match.'));
  if (!S.board) return p.append(h('div', { class: 'skeleton' }));
  if (!S.board.length) return p.append(card(null, h('div', { class: 'empty' }, 'No predictions yet. Be the first on the board.')));
  p.append(card('Top fans', h('div', {}, S.board.map((e) => h('div', { class: `lb${S.user && e.userId === S.user.id ? ' me' : ''}` }, h('span', { class: 'rank' }, e.rank), h('span', { class: 'av' }, e.name[0].toUpperCase()), h('div', { class: 'nm' }, e.name + (S.user && e.userId === S.user.id ? ' (you)' : ''), h('small', {}, plural(e.predictions, 'prediction'))), h('span', { class: 'pt' }, e.points))))));
}
async function loadBoard() { try { S.board = (await api(`/matches/${MATCH}/leaderboard`)).leaderboard; } catch { S.board = []; } if (S.tab === 'leaderboard') renderPanel(); }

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
async function loadChat() { try { const r = await api(`/matches/${MATCH}/chat`); const ids = new Set(S.chat.map((c) => c.id)); S.chat = [...r.messages.filter((x) => !ids.has(x.id)), ...S.chat].sort((a, b) => a.id - b.id); } catch {} if (S.tab === 'chat') renderPanel(); }

const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
function askPanel(p) {
  const out = h('div', { role: 'status', 'aria-live': 'polite' });
  const input = h('input', { id: 'askIn', maxlength: '300', placeholder: 'Ask anything about this match', 'aria-label': 'Question about the match' });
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

/* ---------- auth ---------- */
let mode = 'login';
function openAuth() { setMode('login'); $('#authErr').hidden = true; $('#authDlg').showModal(); $('#aEmail').focus(); }
function setMode(m) {
  mode = m; $('#authTitle').textContent = m === 'login' ? 'Sign in' : 'Create account'; $('#authGo').textContent = m === 'login' ? 'Sign in' : 'Sign up';
  $('#authSwap').textContent = m === 'login' ? 'Create account' : 'I have an account'; $('#nameRow').hidden = m === 'login';
  $('#aPass').autocomplete = m === 'login' ? 'current-password' : 'new-password';
}
$('#authSwap').onclick = () => setMode(mode === 'login' ? 'signup' : 'login');
$('#authClose').onclick = () => $('#authDlg').close();
$('#authForm').addEventListener('submit', async (e) => {
  e.preventDefault(); const err = $('#authErr'); err.hidden = true;
  try {
    const r = await api(`/auth/${mode}`, { method: 'POST', body: { email: $('#aEmail').value, password: $('#aPass').value, name: $('#aName').value } });
    S.token = r.token; S.user = r.user; localStorage.setItem('kb_token', r.token); localStorage.setItem('kb_user', JSON.stringify(r.user));
    $('#authDlg').close(); paintAuth(); toast(`Welcome, ${r.user.name}`); loadPreds(); renderPanel();
  } catch (x) { err.textContent = x.message; err.hidden = false; }
});
function paintAuth() { const b = $('#authBtn'); b.textContent = S.user ? 'Sign out' : 'Sign in'; b.setAttribute('aria-label', S.user ? `Signed in as ${S.user.name}. Sign out` : 'Sign in'); b.onclick = S.user ? signOut : openAuth; }
function signOut() { S.token = S.user = null; S.preds = []; localStorage.removeItem('kb_token'); localStorage.removeItem('kb_user'); paintAuth(); renderPanel(); toast('Signed out'); }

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

/* ---------- boot ---------- */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
addEventListener('hashchange', () => { const t = location.hash.slice(1); if (TABS.includes(t) && t !== S.tab) selectTab(t, { push: false }); });
paintAuth(); paintAlerts(); setBadge(); selectTab(S.tab, { push: false });
await load(); connect();
