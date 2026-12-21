const MATCH = 'demo';
const $ = (s) => document.querySelector(s);
const desktop = matchMedia('(min-width: 960px)');
const S = { m: null, balls: [], lastSeq: 0, token: localStorage.getItem('kb_token'), user: JSON.parse(localStorage.getItem('kb_user') || 'null'),
  tab: 'feed', chat: [], board: null, preds: [], summaries: {}, pick: null, alerts: localStorage.getItem('kb_alerts') === '1', loadErr: null, loading: true, newSeq: 0 };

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
const chipFor = (b) => (b.wicket ? ['W', 'w'] : b.extraType === 'wd' ? ['Wd', 'x'] : b.extraType === 'nb' ? [`Nb${b.runs ? '+' + b.runs : ''}`, 'x'] : [String(b.runs), b.runs >= 4 ? 'r' + b.runs : '']);
const overRuns = (balls) => balls.reduce((a, b) => a + b.total, 0);

/* ---------- scoreboard ---------- */
function renderScore() {
  const m = S.m; if (!m) return;
  const s = m.score;
  $('#matchTitle').textContent = m.title;
  const tag = $('#inningsTag'); tag.hidden = false; tag.textContent = `Innings ${m.innings}`;
  $('#team').textContent = m.battingTeam;
  $('#bigScore').textContent = `${s.runs}/${s.wickets}`; $('#bigScore').setAttribute('aria-label', `${s.runs} for ${s.wickets}`);
  $('#overs').textContent = s.overs; $('#rr').textContent = Number(s.runRate).toFixed(2);
  $('#targetBox').hidden = m.target == null; if (m.target != null) $('#target').textContent = m.target;
  const chase = $('#chase');
  if (m.target != null) { chase.hidden = false; chase.textContent = `Need ${Math.max(0, m.target - s.runs)} from ${Math.max(0, m.oversLimit * 6 - s.legalBalls)} balls`; } else chase.hidden = true;
  $('#crease').textContent = m.atCrease ? `On strike ${m.atCrease.striker}, with ${m.atCrease.nonStriker}` : '';
  renderOver();
}
function renderOver() {
  const m = S.m, list = $('#overBalls'); if (!m) return;
  const inn = S.balls.filter((b) => b.innings === m.innings);
  const last = inn.at(-1); list.replaceChildren();
  if (!last) { $('#overLabel').textContent = 'This over'; for (let i = 0; i < 6; i++) list.append(h('li', { class: 'ob slot' }, '·')); return; }
  const cur = inn.filter((b) => b.over === last.over);
  $('#overLabel').textContent = `Over ${last.over + 1}`;
  for (const b of cur) { const [t, c] = chipFor(b); list.append(h('li', { class: `ob ${c === 'r4' ? 'b4' : c === 'r6' ? 'b6' : c}`, 'aria-label': b.wicket ? 'Wicket' : b.extraType ? `Extra ${t}` : `${t} runs` }, t)); }
  for (let i = cur.filter((b) => b.legal).length; i < 6; i++) list.append(h('li', { class: 'ob slot', 'aria-hidden': 'true' }, '·'));
}
function setLatest(b) {
  const el = $('#latest'); el.textContent = b.commentary || ''; el.classList.toggle('wicket', b.wicket);
  $('#srLive').textContent = `Over ${b.over + 1}.${b.ball}: ${b.commentary}. Score ${b.score.runs} for ${b.score.wickets}.`;
}
function inningsOver(b) { const m = S.m; return b.score.legalBalls >= m.oversLimit * 6 || b.score.wickets >= 10 || (b.target != null && b.score.runs >= b.target); }

/* ---------- data flow ---------- */
function onBall(b) {
  if (b.seq <= S.lastSeq) return;
  const gap = b.seq > S.lastSeq + 1 && S.lastSeq > 0;
  S.lastSeq = b.seq; S.newSeq = b.seq;
  if (!S.balls.some((x) => x.seq === b.seq)) S.balls.push(b);
  S.balls.sort((a, c) => a.seq - c.seq); if (S.balls.length > 150) S.balls.splice(0, S.balls.length - 150);
  const m = S.m;
  if (m) {
    if (b.innings === m.innings) {
      m.score = b.score; if (m.nextOver != null && m.nextOver <= b.over) m.nextOver = b.over + 1 < m.oversLimit ? b.over + 1 : null;
      renderScore();
      if (inningsOver(b)) setTimeout(refreshMatch, 400 + Math.random() * 1200); // jitter: avoid a thundering herd
    } else if (b.innings > m.innings) refreshMatch();
  }
  setLatest(b); renderFeed();
  if (b.wicket) wicketAlert(b);
  if (panelTab() === 'predict' && b.ball === 1) renderPanel();
  if (gap) catchUp();
}
async function catchUp() { try { const r = await api(`/matches/${MATCH}/balls?since=${S.lastSeq}`); r.balls.forEach(onBall); } catch {} }
async function refreshMatch() {
  try { S.m = await api(`/matches/${MATCH}`); S.loadErr = null; renderScore(); if (panelTab() === 'predict') renderPanel(); } catch (e) { if (!S.m) S.loadErr = e.message; renderScore(); }
}
async function load() {
  S.loading = true; renderFeed(); renderPanel();
  try {
    await refreshMatch();
    const r = await api(`/matches/${MATCH}/balls?since=${Math.max(0, (S.m?.lastSeq ?? 0) - 60)}`);
    S.balls = r.balls; S.lastSeq = r.lastSeq; if (r.balls.length) setLatest(r.balls.at(-1));
    S.loadErr = null; $('#scoreErr').hidden = true;
  } catch (e) { S.loadErr = e.message; $('#scoreErr').textContent = `Couldn't load the match: ${e.message}`; $('#scoreErr').hidden = false; }
  S.loading = false; S.newSeq = 0; renderScore(); renderFeed(); renderPanel();
}

/* ---------- websocket with gapless reconnect ---------- */
let ws, retry = 0, timer;
function setConn(state) {
  const el = $('#conn'); el.dataset.state = state;
  el.lastElementChild.textContent = state === 'live' ? 'Live' : state === 'wait' ? 'Connecting' : 'Reconnecting';
}
function connect() {
  clearTimeout(timer); if (ws && ws.readyState <= 1) return;
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?matchId=${MATCH}&since=${S.lastSeq}`); // server replays everything after lastSeq first
  setConn('wait');
  ws.onopen = () => { retry = 0; setConn('live'); };
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.type === 'ball') onBall(m);
    else if (m.type === 'commentary') { const b = S.balls.find((x) => x.seq === m.seq); if (b) { b.commentary = m.text; if (b.seq === S.lastSeq) setLatest(b); S.newSeq = 0; renderFeed(); } }
    else if (m.type === 'chat') { if (!S.chat.some((c) => c.id === m.id)) { S.chat.push(m); if (panelTab() === 'chat') appendChat(m); } }
    else if (m.type === 'leaderboard') { S.board = m.entries; if (panelTab() === 'board') renderPanel(); if (S.user) loadPreds(); }
    else if (m.type === 'summary') { S.summaries[m.innings] = m; toast(`Innings ${m.innings} summary ready`); renderFeed(); }
  };
  ws.onclose = () => { setConn('bad'); timer = setTimeout(connect, Math.min(8000, 500 * 2 ** retry++) + Math.random() * 300); };
  ws.onerror = () => ws.close();
}
addEventListener('online', () => { retry = 0; connect(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && (!ws || ws.readyState > 1)) connect(); });

/* ---------- tabs: bottom bar on mobile, side workspace on desktop ---------- */
const TABS = ['feed', 'predict', 'board', 'chat', 'ask'];
const panelTab = () => (S.tab === 'feed' ? (desktop.matches ? 'predict' : null) : S.tab);
function selectTab(t, focus) {
  S.tab = t; const active = panelTab() ?? 'feed';
  document.body.dataset.tab = S.tab === 'feed' && desktop.matches ? 'predict' : S.tab;
  document.querySelectorAll('[role=tab]').forEach((b) => { const on = b.dataset.tab === active; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
  $('#panel').setAttribute('aria-labelledby', `t-${active}`);
  const p = panelTab(); if (p === 'board') loadBoard(); if (p === 'chat') loadChat(); if (p === 'predict' && S.user) loadPreds();
  renderPanel(); window.scrollTo({ top: 0 });
}
document.querySelectorAll('[role=tab]').forEach((b) => b.addEventListener('click', () => selectTab(b.dataset.tab)));
$('.tabbar').addEventListener('keydown', (e) => {
  const list = TABS.filter((t) => desktop.matches ? t !== 'feed' : true), i = list.indexOf(panelTab() ?? 'feed'); let n = null;
  if (e.key === 'ArrowRight') n = (i + 1) % list.length; else if (e.key === 'ArrowLeft') n = (i + list.length - 1) % list.length; else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = list.length - 1;
  if (n != null) { e.preventDefault(); selectTab(list[n], true); }
});
desktop.addEventListener('change', () => selectTab(S.tab));

/* ---------- panels ---------- */
function renderPanel() {
  const p = $('#panel'), t = panelTab(); p.replaceChildren(); if (!t) return;
  if (S.loading) return p.append(h('div', { 'aria-busy': 'true', 'aria-label': 'Loading' }, h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' })));
  ({ predict: predictPanel, board: boardPanel, chat: chatPanel, ask: askPanel })[t](p);
}

function renderFeed() {
  const f = $('#feedPane'); f.replaceChildren();
  if (S.loading) return f.append(h('div', { 'aria-busy': 'true', 'aria-label': 'Loading' }, h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' })));
  if (S.loadErr && !S.balls.length) return f.append(h('div', { class: 'error', role: 'alert' }, `Couldn't load the feed: ${S.loadErr} `, h('button', { class: 'btn', style: 'margin-left:8px', onclick: load }, 'Retry')));
  f.append(h('div', { class: 'feed-head' }, h('b', {}, 'Ball by ball'), h('span', {}, `${S.balls.length} deliveries`)));
  Object.values(S.summaries).slice(-1).forEach((s) => f.append(h('div', { class: 'sumcard' }, h('h3', {}, `Innings ${s.innings} summary: ${s.battingTeam} ${s.total}/${s.wickets}`), h('p', {}, s.summary), h('ul', {}, s.highlights.map((x) => h('li', {}, x))))));
  if (!S.balls.length) return f.append(h('div', { class: 'empty' }, 'No balls yet. The next delivery will appear here.'));
  const list = h('div', { role: 'feed', 'aria-label': 'Deliveries, newest first' });
  for (const b of [...S.balls].reverse().slice(0, 60)) {
    const [t, c] = chipFor(b);
    list.append(h('article', { class: `row${b.seq === S.newSeq ? ' new' : ''}` },
      h('span', { class: `chip ${c}`, 'aria-label': b.wicket ? 'Wicket' : `${t} runs` }, t),
      h('div', {}, h('p', {}, b.commentary), h('small', {}, `Over ${b.over}.${b.ball} · ${b.bowler} to ${b.batter} · ${b.score.runs}/${b.score.wickets}`))));
  }
  f.append(list);
}

function predictPanel(p) {
  const m = S.m;
  if (!m) return p.append(h('div', { class: 'empty' }, 'Match not loaded yet.'));
  if (m.nextOver == null) return p.append(h('h2', {}, 'Predict the over'), h('p', { class: 'empty' }, 'No over left to predict in this innings. The next innings opens in moments.'));
  p.append(h('h2', {}, `Over ${m.nextOver + 1}: how many runs?`), h('p', { class: 'sub' }, '10 points for the right bucket, 3 for the one next to it. Locks when the over starts.'));
  const grp = h('div', { class: 'buckets', role: 'radiogroup', 'aria-label': 'Runs bucket' });
  for (const bk of ['0-5', '6-10', '11+']) grp.append(h('button', { class: 'bucket', role: 'radio', 'aria-checked': S.pick === bk, type: 'button', onclick: () => { S.pick = bk; renderPanel(); } }, bk));
  const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
  const mine = S.preds.find((x) => x.innings === m.innings && x.over === m.nextOver);
  if (mine) msg.textContent = `Your pick for this over is ${mine.bucket}. It's locked in.`;
  const go = h('button', { class: 'btn primary block', disabled: S.user ? (!S.pick || !!mine) : false, onclick: async () => {
    if (!S.user) return openAuth();
    go.disabled = true;
    try { await api(`/matches/${MATCH}/predictions`, { method: 'POST', body: { innings: m.innings, over: m.nextOver, bucket: S.pick } }); toast('Prediction locked in'); await loadPreds(); }
    catch (e) { msg.textContent = e.status === 409 ? `Too late, or you already predicted this over.` : e.message; go.disabled = false; }
  } }, S.user ? 'Lock in prediction' : 'Sign in to predict');
  p.append(grp, go, msg);
  if (S.user && S.preds.length) p.append(h('div', { class: 'sec' }, 'Your predictions'), h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Over'), h('th', {}, 'Pick'), h('th', { class: 'n' }, 'Points'))), h('tbody', {}, S.preds.slice(0, 8).map((x) => h('tr', {}, h('td', {}, `${x.innings}.${x.over + 1}`), h('td', {}, x.bucket), h('td', { class: 'n' }, x.scored ? x.points : 'Pending'))))));
}
async function loadPreds() { if (!S.user) return; try { S.preds = (await api(`/matches/${MATCH}/predictions/me`)).predictions; if (panelTab() === 'predict') renderPanel(); } catch {} }

function boardPanel(p) {
  p.append(h('h2', {}, 'Leaderboard'), h('p', { class: 'sub' }, 'Ranked by prediction points this match.'));
  if (!S.board) p.append(h('div', { class: 'skeleton' }));
  else if (!S.board.length) p.append(h('p', { class: 'empty' }, 'No predictions yet. Be the first.'));
  else p.append(h('table', {}, h('thead', {}, h('tr', {}, h('th', { class: 'r' }, '#'), h('th', {}, 'Fan'), h('th', { class: 'n' }, 'Points'))), h('tbody', {}, S.board.map((e) => h('tr', { class: S.user && e.userId === S.user.id ? 'me' : '' }, h('td', { class: 'r' }, e.rank), h('td', {}, e.name), h('td', { class: 'n' }, e.points))))));
}
async function loadBoard() { try { S.board = (await api(`/matches/${MATCH}/leaderboard`)).leaderboard; } catch { S.board = []; } if (panelTab() === 'board') renderPanel(); }

const chatLine = (m) => h('div', { class: 'msg' }, h('b', {}, m.name), m.text);
function appendChat(m) { const l = $('#chatList'); if (!l) return; l.querySelector('.empty')?.remove(); const stick = l.scrollTop + l.clientHeight >= l.scrollHeight - 40; l.append(chatLine(m)); if (stick) l.scrollTop = l.scrollHeight; }
function chatPanel(p) {
  const list = h('div', { class: 'chat-list', id: 'chatList', role: 'log', 'aria-live': 'polite', 'aria-label': 'Fan chat' });
  if (!S.chat.length) list.append(h('p', { class: 'empty' }, 'No messages yet. Say something.')); else S.chat.slice(-60).forEach((m) => list.append(chatLine(m)));
  const err = h('p', { class: 'error', role: 'alert', hidden: true });
  const input = h('input', { id: 'chatIn', maxlength: '280', placeholder: S.user ? 'Message the fans' : 'Sign in to chat', 'aria-label': 'Chat message', autocomplete: 'off', disabled: !S.user });
  const form = h('form', { class: 'composer', onsubmit: async (e) => {
    e.preventDefault(); const text = input.value.trim(); if (!text) return; err.hidden = true;
    try { await api(`/matches/${MATCH}/chat`, { method: 'POST', body: { text } }); input.value = ''; }
    catch (x) { err.textContent = x.status === 422 ? 'That message was blocked by moderation. Keep it friendly.' : x.status === 429 ? `Slow down. You can send again in ${x.retry || 'a few'}s.` : x.message; err.hidden = false; }
  } }, input, S.user ? h('button', { class: 'icon-btn primary', type: 'submit', 'aria-label': 'Send message', style: 'background:var(--acc);color:var(--acc-ink);border-color:var(--acc)' }, icon('send')) : h('button', { class: 'btn primary', type: 'button', onclick: openAuth }, 'Sign in'));
  p.append(h('h2', {}, 'Fan chat'), list, err, form);
  requestAnimationFrame(() => (list.scrollTop = list.scrollHeight));
}
async function loadChat() { try { const r = await api(`/matches/${MATCH}/chat`); const ids = new Set(S.chat.map((c) => c.id)); S.chat = [...r.messages.filter((x) => !ids.has(x.id)), ...S.chat].sort((a, b) => a.id - b.id); } catch {} if (panelTab() === 'chat') renderPanel(); }

const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
function askPanel(p) {
  const out = h('div', { role: 'status', 'aria-live': 'polite' });
  const input = h('input', { id: 'askIn', maxlength: '300', placeholder: 'Who is the top scorer?', 'aria-label': 'Question about the match' });
  async function ask(q) {
    q = (q ?? input.value).trim(); if (!q) return; input.value = q; out.replaceChildren(h('div', { class: 'skeleton' }));
    try { const r = await api(`/matches/${MATCH}/ask`, { method: 'POST', body: { question: q } });
      out.replaceChildren(h('div', { class: `answer ${r.grounded ? '' : 'refused'}` }, r.answer, h('small', {}, r.grounded ? `From match data${r.source === 'llm' ? ', AI answer verified against the data' : ''}` : 'Not answerable from match data')));
      if ('speechSynthesis' in window && S.voice) speechSynthesis.speak(new SpeechSynthesisUtterance(r.answer)); }
    catch (e) { out.replaceChildren(h('div', { class: 'error', role: 'alert' }, e.message)); }
  }
  const mic = Rec ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Ask by voice', onclick: () => { const r = new Rec(); r.lang = 'en-IN'; S.voice = true; r.onresult = (e) => ask(e.results[0][0].transcript); r.onerror = () => toast('Voice input unavailable'); r.start(); toast('Listening'); } }, icon('mic')) : null;
  p.append(h('h2', {}, 'Ask the match'), h('p', { class: 'sub' }, 'Answers come only from recorded balls. If the data can’t answer, you’ll be told.'),
    h('form', { class: 'ask-form', onsubmit: (e) => { e.preventDefault(); ask(); } }, input, mic, h('button', { class: 'btn primary', type: 'submit' }, 'Ask')),
    h('div', { class: 'chips' }, ['Who is the top scorer?', 'What is the score?', 'Who is the best bowler?', 'How many sixes?', 'Last wicket?'].map((q) => h('button', { type: 'button', onclick: () => ask(q) }, q))), out);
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
function paintAuth() { const b = $('#authBtn'); b.lastElementChild.textContent = S.user ? S.user.name : 'Sign in'; b.setAttribute('aria-label', S.user ? `Signed in as ${S.user.name}. Sign out` : 'Sign in'); b.title = S.user ? 'Sign out' : 'Sign in'; b.onclick = S.user ? signOut : openAuth; }
function signOut() { S.token = S.user = null; S.preds = []; localStorage.removeItem('kb_token'); localStorage.removeItem('kb_user'); paintAuth(); renderPanel(); toast('Signed out'); }

/* ---------- wicket alerts ---------- */
function paintAlerts() { $('#alerts').setAttribute('aria-pressed', S.alerts); }
$('#alerts').onclick = async () => {
  if (!S.alerts && 'Notification' in window && Notification.permission !== 'granted') { if ((await Notification.requestPermission()) !== 'granted') return toast('Notifications are blocked in your browser'); }
  S.alerts = !S.alerts; localStorage.setItem('kb_alerts', S.alerts ? '1' : '0'); paintAlerts(); toast(S.alerts ? 'Wicket alerts on' : 'Wicket alerts off');
};
async function wicketAlert(b) {
  toast(`Wicket: ${b.dismissed}, ${b.wicketType}`);
  if (!S.alerts || !('Notification' in window) || Notification.permission !== 'granted') return;
  const o = { body: b.commentary, tag: `w${b.seq}` };
  try { (await navigator.serviceWorker?.ready)?.showNotification(`Wicket. ${b.score.runs}/${b.score.wickets}`, o); } catch { new Notification(`Wicket. ${b.score.runs}/${b.score.wickets}`, o); }
}

/* ---------- boot ---------- */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
paintAuth(); paintAlerts(); selectTab('feed');
await load(); connect();
