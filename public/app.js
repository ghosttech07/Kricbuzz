const MATCH = 'demo';
const $ = (s) => document.querySelector(s);
const S = { m: null, balls: [], lastSeq: 0, token: localStorage.getItem('kb_token'), user: JSON.parse(localStorage.getItem('kb_user') || 'null'),
  tab: 'feed', chat: [], board: null, preds: [], summaries: {}, pick: null, alerts: localStorage.getItem('kb_alerts') === '1', loadErr: null, loading: true };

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
async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api${path}`, { method, headers: { 'content-type': 'application/json', ...(S.token ? { authorization: `Bearer ${S.token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error?.message || `Request failed (${res.status})`), { status: res.status, retry: res.headers.get('retry-after') });
  return data;
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 3500); }
const chipFor = (b) => (b.wicket ? ['W', 'w'] : b.extraType === 'wd' ? ['Wd', 'x'] : b.extraType === 'nb' ? [`Nb${b.runs ? '+' + b.runs : ''}`, 'x'] : [String(b.runs), b.runs >= 4 ? 'r' + b.runs : '']);

/* ---------- scoreboard ---------- */
function renderScore() {
  const m = S.m; if (!m) return;
  $('#matchTitle').textContent = m.title + (m.innings ? ` · Innings ${m.innings}` : '');
  $('#team').textContent = m.battingTeam;
  const s = m.score;
  $('#bigScore').textContent = `${s.runs}/${s.wickets}`; $('#bigScore').setAttribute('aria-label', `${s.runs} for ${s.wickets}`);
  $('#overs').textContent = s.overs; $('#rr').textContent = Number(s.runRate).toFixed(2);
  $('#targetBox').hidden = m.target == null; if (m.target != null) $('#target').textContent = m.target;
  $('#crease').textContent = m.atCrease ? `On strike: ${m.atCrease.striker} · ${m.atCrease.nonStriker}` : '';
}
function setLatest(b) {
  const el = $('#latest'); el.textContent = b.commentary || ''; el.classList.toggle('wicket', b.wicket);
  $('#srLive').textContent = `${b.over + 1}.${b.ball}: ${b.commentary}. Score ${b.score.runs} for ${b.score.wickets}.`;
}
function inningsOver(b) { const m = S.m; return b.score.legalBalls >= m.oversLimit * 6 || b.score.wickets >= 10 || (b.target != null && b.score.runs >= b.target); }

/* ---------- data flow ---------- */
function onBall(b) {
  if (b.seq <= S.lastSeq) return;
  const gap = b.seq > S.lastSeq + 1 && S.lastSeq > 0;
  S.lastSeq = b.seq;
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
  setLatest(b);
  if (b.wicket) wicketAlert(b);
  if (S.tab === 'feed') renderPanel(); else if (S.tab === 'predict' && b.ball === 1) renderPanel();
  if (gap) catchUp();
}
async function catchUp() { try { const r = await api(`/matches/${MATCH}/balls?since=${S.lastSeq}`); r.balls.forEach(onBall); } catch {} }
async function refreshMatch() {
  try { S.m = await api(`/matches/${MATCH}`); S.loadErr = null; renderScore(); if (['predict', 'feed'].includes(S.tab)) renderPanel(); } catch (e) { if (!S.m) S.loadErr = e.message; renderScore(); }
}
async function load() {
  S.loading = true; renderPanel();
  try {
    await refreshMatch();
    const r = await api(`/matches/${MATCH}/balls?since=${Math.max(0, (S.m?.lastSeq ?? 0) - 60)}`);
    S.balls = r.balls; S.lastSeq = r.lastSeq; if (r.balls.length) setLatest(r.balls.at(-1));
    S.loadErr = null;
  } catch (e) { S.loadErr = e.message; $('#scoreErr').textContent = `Couldn't load the match: ${e.message}`; $('#scoreErr').hidden = false; }
  S.loading = false; renderScore(); renderPanel();
  if (!S.loadErr) $('#scoreErr').hidden = true;
}

/* ---------- websocket with gapless reconnect ---------- */
let ws, retry = 0, timer;
function setConn(state) {
  const el = $('#conn'); el.className = `pill pill-${state === 'live' ? 'ok' : state === 'wait' ? 'wait' : 'bad'}`;
  el.textContent = state === 'live' ? 'Live' : state === 'wait' ? 'Connecting…' : 'Offline — retrying';
}
function connect() {
  clearTimeout(timer); if (ws && ws.readyState <= 1) return;
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?matchId=${MATCH}&since=${S.lastSeq}`); // server replays everything after lastSeq first
  setConn('wait');
  ws.onopen = () => { retry = 0; setConn('live'); };
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.type === 'ball') onBall(m);
    else if (m.type === 'commentary') { const b = S.balls.find((x) => x.seq === m.seq); if (b) { b.commentary = m.text; if (b.seq === S.lastSeq) setLatest(b); if (S.tab === 'feed') renderPanel(); } }
    else if (m.type === 'chat') { if (!S.chat.some((c) => c.id === m.id)) { S.chat.push(m); if (S.tab === 'chat') appendChat(m); } }
    else if (m.type === 'leaderboard') { S.board = m.entries; if (S.tab === 'board') renderPanel(); if (S.user) loadPreds(); }
    else if (m.type === 'summary') { S.summaries[m.innings] = m; toast(`Innings ${m.innings} summary ready`); if (S.tab === 'feed') renderPanel(); }
  };
  ws.onclose = () => { setConn('bad'); timer = setTimeout(connect, Math.min(8000, 500 * 2 ** retry++) + Math.random() * 300); };
  ws.onerror = () => ws.close();
}
addEventListener('online', () => { retry = 0; connect(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && (!ws || ws.readyState > 1)) connect(); });

/* ---------- tabs ---------- */
const TABS = ['feed', 'predict', 'board', 'chat', 'ask'];
function selectTab(t, focus) {
  S.tab = t;
  document.querySelectorAll('[role=tab]').forEach((b) => { const on = b.dataset.tab === t; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
  $('#panel').setAttribute('aria-labelledby', `t-${t}`);
  if (t === 'board') loadBoard(); if (t === 'chat') loadChat(); if (t === 'predict' && S.user) loadPreds();
  renderPanel();
}
document.querySelectorAll('[role=tab]').forEach((b) => b.addEventListener('click', () => selectTab(b.dataset.tab)));
$('.tabs').addEventListener('keydown', (e) => {
  const i = TABS.indexOf(S.tab); let n = null;
  if (e.key === 'ArrowRight') n = (i + 1) % TABS.length; else if (e.key === 'ArrowLeft') n = (i + TABS.length - 1) % TABS.length; else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = TABS.length - 1;
  if (n != null) { e.preventDefault(); selectTab(TABS[n], true); }
});

/* ---------- panels ---------- */
function renderPanel() {
  const p = $('#panel'); p.replaceChildren();
  if (S.loading) return p.append(h('div', { 'aria-busy': 'true', 'aria-label': 'Loading' }, h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' })));
  ({ feed: feedPanel, predict: predictPanel, board: boardPanel, chat: chatPanel, ask: askPanel })[S.tab](p);
}

function feedPanel(p) {
  if (S.loadErr && !S.balls.length) return p.append(h('div', { class: 'error', role: 'alert' }, `Couldn't load the feed: ${S.loadErr} `, h('button', { class: 'btn', onclick: load }, 'Retry')));
  Object.values(S.summaries).slice(-1).forEach((s) => p.append(h('div', { class: 'card' }, h('h3', {}, `Innings ${s.innings} summary — ${s.battingTeam} ${s.total}/${s.wickets}`), h('p', {}, s.summary), h('ul', {}, s.highlights.map((x) => h('li', {}, x))))));
  if (!S.balls.length) return p.append(h('div', { class: 'empty' }, 'No balls yet — the next delivery will appear here.'));
  const card = h('div', { class: 'card', role: 'feed', 'aria-label': 'Ball by ball' }); let last = null;
  for (const b of [...S.balls].reverse().slice(0, 60)) {
    const key = `${b.innings}-${b.over}`;
    if (key !== last) { card.append(h('div', { class: 'over-sep' }, `Innings ${b.innings} · Over ${b.over + 1}`)); last = key; }
    const [t, c] = chipFor(b);
    card.append(h('article', { class: 'ball' }, h('span', { class: `chip ${c}`, 'aria-label': b.wicket ? 'Wicket' : `${t} runs` }, t), h('div', {}, b.commentary, h('small', {}, `${b.over}.${b.ball} · ${b.bowler} to ${b.batter} · ${b.score.runs}/${b.score.wickets}`))));
  }
  p.append(card);
}

function predictPanel(p) {
  const m = S.m;
  if (!m) return p.append(h('div', { class: 'empty' }, 'Match not loaded yet.'));
  const card = h('div', { class: 'card' });
  if (m.nextOver == null) card.append(h('h2', {}, 'Predictions'), h('p', { class: 'empty' }, 'No over left to predict in this innings. The next innings opens in moments.'));
  else {
    card.append(h('h2', {}, `Over ${m.nextOver + 1}: how many runs?`), h('p', {}, 'Predict the runs bucket for the next over. 10 points for the right bucket, 3 for the one next to it. Locks when the over starts.'));
    const grp = h('div', { class: 'buckets', role: 'radiogroup', 'aria-label': 'Runs bucket' });
    for (const bk of ['0-5', '6-10', '11+']) grp.append(h('button', { class: 'bucket', role: 'radio', 'aria-checked': S.pick === bk, type: 'button', onclick: () => { S.pick = bk; renderPanel(); } }, bk));
    card.append(grp);
    const msg = h('p', { role: 'status', 'aria-live': 'polite' });
    const mine = S.preds.find((x) => x.innings === m.innings && x.over === m.nextOver);
    if (mine) msg.textContent = `Your pick for this over: ${mine.bucket}. Locked in.`;
    const go = h('button', { class: 'btn primary', disabled: !S.pick || !!mine, onclick: async () => {
      if (!S.user) return openAuth();
      go.disabled = true;
      try { await api(`/matches/${MATCH}/predictions`, { method: 'POST', body: { innings: m.innings, over: m.nextOver, bucket: S.pick } }); toast('Prediction locked in'); await loadPreds(); }
      catch (e) { msg.textContent = e.status === 409 ? `Too late or already predicted: ${e.message}` : e.message; msg.className = 'error'; go.disabled = false; }
    } }, S.user ? 'Lock in prediction' : 'Sign in to predict');
    if (!S.user) go.disabled = false;
    card.append(go, msg);
  }
  p.append(card);
  if (S.user && S.preds.length) p.append(h('div', { class: 'card' }, h('h3', {}, 'Your predictions'), h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Over'), h('th', {}, 'Pick'), h('th', { class: 'n' }, 'Points'))), h('tbody', {}, S.preds.slice(0, 10).map((x) => h('tr', {}, h('td', {}, `${x.innings}.${x.over + 1}`), h('td', {}, x.bucket), h('td', { class: 'n' }, x.scored ? x.points : 'pending')))))));
}
async function loadPreds() { if (!S.user) return; try { S.preds = (await api(`/matches/${MATCH}/predictions/me`)).predictions; if (S.tab === 'predict') renderPanel(); } catch {} }

function boardPanel(p) {
  const card = h('div', { class: 'card' }, h('h2', {}, 'Leaderboard'));
  if (!S.board) card.append(h('div', { class: 'skeleton' }));
  else if (!S.board.length) card.append(h('p', { class: 'empty' }, 'No predictions yet. Be the first!'));
  else card.append(h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Fan'), h('th', { class: 'n' }, 'Pts'))), h('tbody', {}, S.board.map((e) => h('tr', { class: S.user && e.userId === S.user.id ? 'me' : '' }, h('td', {}, e.rank), h('td', {}, e.name), h('td', { class: 'n' }, e.points))))));
  p.append(card);
}
async function loadBoard() { try { S.board = (await api(`/matches/${MATCH}/leaderboard`)).leaderboard; } catch { S.board = []; } if (S.tab === 'board') renderPanel(); }

function chatLine(m) { return h('div', { class: 'msg' }, h('b', {}, m.name), ': ', m.text); }
function appendChat(m) { const l = $('#chatList'); if (!l) return; l.querySelector('.empty')?.remove(); const stick = l.scrollTop + l.clientHeight >= l.scrollHeight - 40; l.append(chatLine(m)); if (stick) l.scrollTop = l.scrollHeight; }
function chatPanel(p) {
  const list = h('div', { class: 'chat-list', id: 'chatList', role: 'log', 'aria-live': 'polite', 'aria-label': 'Fan chat' });
  if (!S.chat.length) list.append(h('p', { class: 'empty' }, 'No messages yet. Say something!')); else S.chat.slice(-60).forEach((m) => list.append(chatLine(m)));
  const err = h('p', { class: 'error', role: 'alert', hidden: true });
  const input = h('input', { id: 'chatIn', maxlength: '280', placeholder: S.user ? 'Message the fans…' : 'Sign in to chat', 'aria-label': 'Chat message', autocomplete: 'off', disabled: !S.user });
  const form = h('form', { class: 'row', onsubmit: async (e) => {
    e.preventDefault(); const text = input.value.trim(); if (!text) return; err.hidden = true;
    try { await api(`/matches/${MATCH}/chat`, { method: 'POST', body: { text } }); input.value = ''; }
    catch (x) { err.textContent = x.status === 422 ? 'That message was blocked by moderation. Keep it friendly.' : x.status === 429 ? `Slow down — you can send again in ${x.retry || 'a few'}s.` : x.message; err.hidden = false; }
  } }, input, S.user ? h('button', { class: 'btn primary', type: 'submit' }, 'Send') : h('button', { class: 'btn primary', type: 'button', onclick: openAuth }, 'Sign in'));
  p.append(h('div', { class: 'card' }, h('h2', {}, 'Fan chat'), list, err, form));
  requestAnimationFrame(() => (list.scrollTop = list.scrollHeight));
}
async function loadChat() { try { const r = await api(`/matches/${MATCH}/chat`); const ids = new Set(S.chat.map((c) => c.id)); S.chat = [...r.messages.filter((x) => !ids.has(x.id)), ...S.chat].sort((a, b) => a.id - b.id); } catch {} if (S.tab === 'chat') renderPanel(); }

const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
function askPanel(p) {
  const out = h('div', { role: 'status', 'aria-live': 'polite' });
  const input = h('input', { id: 'askIn', maxlength: '300', placeholder: 'Who is the top scorer?', 'aria-label': 'Question about the match' });
  async function ask(q) {
    q = (q ?? input.value).trim(); if (!q) return; input.value = q; out.replaceChildren(h('div', { class: 'skeleton' }));
    try { const r = await api(`/matches/${MATCH}/ask`, { method: 'POST', body: { question: q } }); out.replaceChildren(h('div', { class: `answer ${r.grounded ? '' : 'refused'}` }, r.answer, h('small', { style: 'display:block;color:var(--mute);margin-top:6px' }, r.grounded ? `From match data${r.source === 'llm' ? ' (AI, verified)' : ''}` : 'Not answerable from match data')));
      if ('speechSynthesis' in window && S.voice) speechSynthesis.speak(new SpeechSynthesisUtterance(r.answer)); }
    catch (e) { out.replaceChildren(h('div', { class: 'error', role: 'alert' }, e.message)); }
  }
  const mic = Rec ? h('button', { class: 'btn', type: 'button', 'aria-label': 'Ask by voice', onclick: () => { const r = new Rec(); r.lang = 'en-IN'; S.voice = true; r.onresult = (e) => ask(e.results[0][0].transcript); r.onerror = () => toast('Voice input unavailable'); r.start(); toast('Listening…'); } }, '🎤') : null;
  p.append(h('div', { class: 'card' }, h('h2', {}, 'Ask the match'), h('p', {}, 'Answers come only from recorded balls. If the data can’t answer, I’ll say so.'),
    h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); ask(); } }, input, mic, h('button', { class: 'btn primary', type: 'submit' }, 'Ask')),
    h('div', { class: 'chips' }, ['Who is the top scorer?', 'What is the score?', 'Who is the best bowler?', 'How many sixes?', 'Last wicket?'].map((q) => h('button', { type: 'button', onclick: () => ask(q) }, q))), out));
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
function paintAuth() { const b = $('#authBtn'); b.textContent = S.user ? `${S.user.name} · Sign out` : 'Sign in'; b.onclick = S.user ? signOut : openAuth; }
function signOut() { S.token = S.user = null; S.preds = []; localStorage.removeItem('kb_token'); localStorage.removeItem('kb_user'); paintAuth(); renderPanel(); }

/* ---------- wicket alerts (bonus) ---------- */
function paintAlerts() { $('#alerts').setAttribute('aria-pressed', S.alerts); }
$('#alerts').onclick = async () => {
  if (!S.alerts && 'Notification' in window && Notification.permission !== 'granted') { if ((await Notification.requestPermission()) !== 'granted') return toast('Notifications are blocked in your browser'); }
  S.alerts = !S.alerts; localStorage.setItem('kb_alerts', S.alerts ? '1' : '0'); paintAlerts(); toast(S.alerts ? 'Wicket alerts on' : 'Wicket alerts off');
};
async function wicketAlert(b) {
  toast(`WICKET! ${b.dismissed} ${b.wicketType}`);
  if (!S.alerts || !('Notification' in window) || Notification.permission !== 'granted') return;
  const o = { body: b.commentary, tag: `w${b.seq}` };
  try { (await navigator.serviceWorker?.ready)?.showNotification(`Wicket! ${b.score.runs}/${b.score.wickets}`, o); } catch { new Notification(`Wicket! ${b.score.runs}/${b.score.wickets}`, o); }
}

/* ---------- boot ---------- */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
paintAuth(); paintAlerts();
await load(); connect();
