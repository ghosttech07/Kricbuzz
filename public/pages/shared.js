// Pieces that more than one of the later pages use.
import { h, avatar, teamBy, S, plural, card, subHead, emptyCard, repaint, openAuth, api, MATCH, toast, loadPreds, footNote, skel, go, icon, off, setTitle } from '/app.js';
import { shortName, lineup, battingTeam, bowlingTeam, shortHow } from '/shared/game.js';
const label = (b) => (b.wicket ? ['W', 'w'] : b.extraType === 'wd' ? ['Wd', 'x'] : b.extraType === 'nb' ? [`Nb${b.runs ? '+' + b.runs : ''}`, 'x'] : b.extraType === 'b' ? [`B${b.extras}`, 'x'] : b.extraType === 'lb' ? [`Lb${b.extras}`, 'x'] : [String(b.runs), b.runs === 6 ? 'b6' : b.runs === 4 ? 'b4' : '']);
const ballEl = (b) => { const [t, c] = label(b); return h('span', { class: `ball ${c}`, 'aria-label': b.wicket ? 'Wicket' : b.extraType ? `Extra ${t}` : `${t} runs` }, t); };
const plink = (n) => h('a', { class: 'plink', href: `#/player/${encodeURIComponent(n)}` }, n);
const logoImg = (src, size = 34) => h('img', { class: 'li-logo', src, alt: '', width: size, height: size });
const twoLogos = (teams) => h('span', { class: 'li-logos' }, teams.map((t) => logoImg(t.logo, 30)));
const val = (...v) => h('strong', { class: 'val' }, v);
const chev = () => h('span', { class: 'li-go', 'aria-hidden': 'true' }, '›');
const liRow = ({ left, title, sub, right, href, label }, ...more) => h(href ? 'a' : 'div', { class: 'li', href, 'aria-label': label }, left, h('span', { class: 'li-m' }, h('b', {}, title), sub ? h('small', {}, sub) : null), right, more);
const listCard = (...rows) => h('section', { class: 'card' }, rows);
const tilesCard = (list, cols = 3) => h('section', { class: 'card tiles-c', style: `--cols:${cols}` }, list.map(([v, k]) => tile(v, k)));
const segBar = (label, items) => h('nav', { class: 'segbar', 'aria-label': label }, items.map(([t, href, on]) => h('a', { href, 'aria-current': on ? 'page' : null }, t)));
const squadList = (list) => listCard(list.map((x) => liRow({ left: avatar(x.name, 1), title: x.name, sub: rolePill(x), right: chev(), href: `#/player/${encodeURIComponent(x.name)}` })));
const kvRows = (list) => h('dl', { class: 'card rows' }, list.map(([k, v]) => h('div', { class: 'row' }, h('dt', {}, k), h('dd', {}, v))));
const ordinal = (n) => `${n}${(n % 100 > 10 && n % 100 < 14 ? '' : ['', 'st', 'nd', 'rd'][n % 10]) || 'th'}`;
/* ---------- written match recap ---------- */
const drawn = (cls, svg) => { const d = h('span', { class: cls }); d.innerHTML = svg; return d; };
const money = (n) => `$${n.toLocaleString('en-US')}`;
const num = (n) => n.toLocaleString('en-US');
const crest = (name, size = 24) => { const t = teamBy(name); return t ? h('img', { src: t.logo, alt: '', width: size, height: size }) : null; };

function commentaryRow(b, brief = false) {
  return h('article', { class: `c-row${b.seq === S.fresh ? ' fresh' : ''}` }, h('div', { class: 'c-ball' }, `${b.over}.${b.ball}`, ballEl(b)),
    h('p', { class: 'c-text' }, b.commentary, brief === true ? null : h('small', {}, `${b.bowler} to ${b.batter}`)));
}

/* ---------- live insights: win probability, projection, partnership, over by over ---------- */
const tile = (v, k) => h('div', { class: 'tile' }, h('b', {}, v), h('span', {}, k));
const real = () => S.route.name === 'real', nameOf = (n) => (real() ? n : shortName(n)); // real names stay as the record has them
const markOf = (n, team) => { if (real()) return null; const x = lineup(team).find((p) => p.name === n); return x ? (x.captain ? '(c)' : x.keeper ? '(wk)' : null) : null; };
const nameCell = (n, sub, mark) => h('th', { scope: 'row' }, h('div', { class: 'pcell' }, h('div', {}, real() ? h('span', {}, n) : h('a', { class: 'plink', href: `#/player/${encodeURIComponent(n)}`, 'aria-label': mark ? `${n}, ${mark === '(c)' ? 'captain' : 'wicketkeeper'}` : n }, shortName(n), mark ? h('span', { class: 'pmark' }, `\u00a0${mark}`) : null), sub ? h('small', {}, sub) : null)));
const mtable = (cls, label, heads, rows, none) => h('section', { class: 'card' }, h('table', { class: `mt ${cls}`, 'aria-label': label }, h('thead', {}, h('tr', {}, heads.map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, rows.length ? rows : h('tr', {}, h('td', { colspan: heads.length, class: 'empty' }, none)))));
/* an innings number of the T20 schedule, or the two sides themselves for a Test */
const sidesIn = (inn) => (typeof inn === 'number' ? { bat: battingTeam(inn), bowl: bowlingTeam(inn) } : inn);
const batTable = (label, list, inn, live) => mtable('bat', label, ['Batter', 'R', 'B', '4s', '6s', 'SR'], list.map((b) => h('tr', { class: b.out ? '' : 'on' }, nameCell(b.name, b.out ? (real() ? b.how : shortHow(b.how, sidesIn(inn).bowl.players)) : live && b.onStrike ? 'on strike' : 'not out', markOf(b.name, sidesIn(inn).bat)), [`${b.runs}${b.out ? '' : '*'}`, b.balls, b.fours, b.sixes, b.strikeRate.toFixed(1)].map((v) => h('td', {}, v)))), 'Waiting for the innings to start');
const bowlTable = (label, list, inn, on) => mtable('bowl', label, ['Bowler', 'O', 'R', 'W', 'Econ'], list.map((x) => h('tr', { class: on(x) ? 'on' : '' }, nameCell(x.name), [x.overs, x.runs, x.wickets, x.economy.toFixed(1)].map((v) => h('td', {}, v)))), 'No balls bowled yet');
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
    const msg = h('p', { class: 'msg-line', role: 'status', 'aria-live': 'polite' }, mine ? (mine.waiting ? 'Locking it in…' : `Locked in: ${mine.bucket.replace('-', '–')} runs. Good luck!`) : S.predSay ?? ''); if (!mine && S.predSay) msg.classList.add('no');
    const opts = h('div', { class: 'opts', role: 'radiogroup', 'aria-label': 'Runs in the next over' });
    for (const [bk, tag] of [['0-5', 'A quiet over'], ['6-10', 'A decent over'], ['11+', 'A big over']]) opts.append(h('button', { class: 'opt', type: 'button', role: 'radio', 'aria-checked': mine ? mine.bucket === bk : S.pick === bk, disabled: !!mine, onclick: () => { S.pick = bk; S.predSay = null; repaint('predict'); } }, h('b', {}, `${bk.replace('-', '–')} runs`), h('span', {}, tag)));
    const btn = h('button', { class: 'btn primary block', disabled: S.user ? !S.pick || !!mine : false, onclick: async () => {
      if (!S.user) return openAuth();
      const t = { innings: m.innings, over: m.nextOver, bucket: S.pick, scored: false, points: 0, waiting: true }; S.predSay = null; S.preds = [t, ...S.preds]; repaint('predict'); // shown as locked at once, taken back if the server says no
      try { await api(`/matches/${MATCH}/predictions`, { method: 'POST', body: { innings: t.innings, over: t.over, bucket: t.bucket } }); toast('Prediction locked in'); delete t.waiting; repaint('predict'); }
      catch (e) { S.preds = S.preds.filter((x) => x !== t); S.predSay = e.status === 409 ? 'Too late, or you already predicted this over.' : e.message; repaint('predict'); }
      loadPreds();
    } }, S.user ? 'Lock my prediction' : 'Sign in to predict');
    p.append(subHead(`How many runs in over ${m.nextOver + 1}?`, `${c.name} batting`), h('section', { class: 'card opts-c' }, opts, h('div', { class: 'pts' }, h('span', {}, h('b', {}, '+10'), ' right'), h('span', {}, h('b', {}, '+3'), ' one away')), btn, msg), footNote('One prediction per over. It locks the moment the over starts.'));
  }
  if (S.user) p.append(subHead('Your predictions'), mtable('preds', 'Your predictions', ['Over', 'Your pick', 'Points'], S.preds.slice(0, 8).map((x) => h('tr', {}, h('th', { scope: 'row' }, `Over ${x.over + 1}`), h('td', {}, `${x.bucket.replace('-', '–')} runs`), h('td', { class: x.scored && x.points ? 'got' : '' }, x.scored ? `+${x.points}` : 'Pending'))), 'No predictions yet. Make your first one above.'));
}

function boardPanel(p) {
  const onMatch = S.route.name === 'match', me = S.user && S.board?.find((e) => e.userId === S.user.id);
  if (onMatch && me) p.append(h('section', { class: 'card place' }, h('span', {}, h('small', {}, 'Your place'), h('b', {}, `${ordinal(me.rank)} of ${S.board.length}`)), val(plural(me.points, 'point'))));
  p.append(subHead('Leaderboard', 'Points in this match'));
  if (!S.board) return p.append(skel('rows'));
  p.append(S.board.length ? listCard(S.board.map((e) => { const mine = e === me; return h('div', { class: `li${mine ? ' me' : ''}` }, h('span', { class: `rank${e.rank < 4 ? ' top' : ''}` }, e.rank), avatar(e.name, mine ? 1 : 0), h('span', { class: 'li-m' }, h('b', {}, e.name + (mine ? ' (you)' : '')), h('small', {}, plural(e.predictions, 'prediction'))), val(`${e.points} pts`)); }))
    : emptyCard('No predictions yet. Be the first on the board.'));
  if (onMatch) p.append(h('button', { class: 'btn primary block', type: 'button', onclick: () => go('predict') }, 'Predict the next over'));
}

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
  const mic = Rec && !off('mic') ? micButton(input, (said) => ask(said, true)) : null;
  const form = h('form', { class: 'card ask-form', onsubmit: (e) => { e.preventDefault(); ask(); } }, input, mic, h('button', { class: 'btn primary', type: 'submit' }, 'Ask'));
  p.append(h('div', { class: 'answer' }, 'Ask me anything about this match.'), out,
    h('div', { class: 'chips' }, ['Who is the top scorer?', 'What is the score?', 'What is the required run rate?', 'Who scored the most in the match?', 'What happened in the last over?', 'Who hit the most sixes?'].map((q) => h('button', { type: 'button', onclick: () => ask(q) }, q))),
    form, footNote(`Answers come from the recorded balls. If the data can’t answer, it says so.${Rec ? '' : ' To speak your question, use the microphone on your keyboard.'}`));
}

/* ---------- the four main pages: news, tickets, ask AI, play ---------- */
const pageHead = (t) => { setTitle(t); return h('h1', { class: 'sr-only' }, t); };
/** The two sides, matches won between them, how far the tour has got, and who is ahead. */
function seriesScore(d) {
  if (!d.tour) return [];
  const t = d.tour, side = (i) => h('a', { class: 'tour-side', href: `#/team/${d.teams[i].slug}`, 'aria-label': d.teams[i].name }, h('img', { src: d.teams[i].logo, alt: '', width: 72, height: 72 }), h('b', {}, d.teams[i].short));
  return [h('section', { class: 'card tour', 'aria-label': 'Series score' }, h('div', { class: 'tour-top' }, side(0),
    h('div', { class: 'tour-mid' }, h('p', { class: 'tour-n', role: 'img', 'aria-label': `${d.teams[0].name} ${t.won[0]}, ${d.teams[1].name} ${t.won[1]}` }, h('span', {}, t.won[0]), h('i', {}, '-'), h('span', {}, t.won[1])), h('p', { class: 'tour-p' }, `${t.played} / ${t.of} played`)), side(1)),
    h('p', { class: 'tour-line' }, t.line))];
}
const formDots = (form) => h('span', { class: 'form-dots', role: 'img', 'aria-label': `Recent form, newest first: ${form.join(' ') || 'none'}` }, form.map((f) => h('i', { class: `fm ${f}`, 'aria-hidden': 'true' }, f)));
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
const rolePill = (x) => [x.role, x.captain ? 'Captain' : null, x.keeper && !/keeper/i.test(x.role) ? 'Wicketkeeper' : null].filter(Boolean).join(' · ');
export { money, twoLogos, pageHead, listCard, chev, kvRows, tilesCard, num, segBar, logoImg, liRow, val, crest, seriesScore, formDots, plink, scorecardCards, commentaryList, batTable, bowlTable, ballEl, commentaryRow, tablesOf, squadList, drawn, rolePill, askPanel, predictPanel, boardPanel, tile };
