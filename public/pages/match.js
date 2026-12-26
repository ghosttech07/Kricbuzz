// The match centre: every tab of a live, finished or coming match. Loaded when a match is opened, or a moment after the start.
import { h, card, skel, api, MATCH, errBox, icon, toast, $, renderTabs, tabList, setBadge, renderMatch, selectTab, matchLabel, setBar, setTeams, etaEl, S, subHead, plural, avatar, footNote, off, go, openAuth, fetchResults, fitTabs, resultSides, teamBy, unknownTeam, load, panelKey, MORE, TAB_NAME, liveNo, loadPrev, sc, gone, recapPlayer, initial, bubble, appendChat, sent, matchNoNow, emptyCard } from '/app.js';
import { createGraphs } from '/graphs.js';
import { drawn, tilesCard, num, val, listCard, liRow, plink, crest, squadList, kvRows, money, commentaryList, scorecardCards, predictPanel, boardPanel, askPanel, tile, ballEl, batTable, bowlTable, commentaryRow, tablesOf, seriesScore, twoLogos, chev } from '/pages/shared.js';
import { picture, face as portrait } from '/pictures.js';
import { shortName, shortHow, fixtureOf, lineup, seriesOf, buildScorecard, creaseOf, battingTeam, winProbability, projectedScore, battingFirst, partnerships, overByOver, inningsFacts, winTimeline, partnership, wagonShots, pitchMap, keyMoments, playerOfMatch, TEAMS } from '/shared/game.js';
const pairOf = (label, names, on) => { const btns = names.map((n, k) => h('button', { class: 'inns-b', type: 'button', 'aria-pressed': k === 0, onclick: () => { btns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === k))); on(k); } }, n)); return h('div', { class: 'innsw', role: 'group', 'aria-label': label }, btns); };
/** Two results side by side as one bar: first side navy, second red, ties grey. */
function splitBar(label, a, b, ties, la, lb) {
  return h('div', { class: 'split-b' }, h('div', { class: 'split', role: 'img', 'aria-label': label }, a ? h('i', { class: 'a', style: `flex:${a}` }) : null, ties ? h('i', { class: 'c', style: `flex:${ties}` }) : null, b ? h('i', { class: 'b', style: `flex:${b}` }) : null),
    h('div', { class: 'split-l' }, h('span', {}, la), ties ? h('span', { class: 'mid' }, `Tied ${ties}`) : null, h('span', {}, lb)));
}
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
    box.replaceChildren(skel('text')); let s; try { s = await api(`/matches/${MATCH}/events/${r.matchNo}/recap`); } catch (e) { box.replaceChildren(errBox(`Couldn't load the recap: ${e.message}`, load)); return; }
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

/* ---------- match view (live) ---------- */
function mountMatch(tab) {
  $('#view').replaceChildren(document.querySelector('#matchTpl').content.cloneNode(true));
  renderTabs(tabList()); setBadge(); renderMatch(); selectTab(tab, { push: false });
}

/* ---------- upcoming match page, overview, tickets ---------- */
function mountEvent(no) {
  $('#view').replaceChildren(document.querySelector('#matchTpl').content.cloneNode(true));
  const [a, b] = fixtureOf(no).teams, badge = $('#liveBadge'); badge.className = 'badge soon'; badge.lastElementChild.textContent = 'UPCOMING';
  $('#matchTitle').textContent = matchLabel(no); setBar(a, b); setTeams([a], [b]); $('#status').replaceChildren(etaEl(no));
  renderTabs(tabList()); selectTab(S.route.tab, { push: false });
}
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
  if (S.loading) return p.append(skel('table'));
  if (S.loadErr && !S.m) return p.append(errBox(`Couldn't load the match: ${S.loadErr}`, async () => { await load(); }));
  p.dataset.key = panelKey();
  if (MORE.includes(S.tab)) p.append(h('div', { class: 'more-head' }, h('button', { type: 'button', class: 'link', onclick: () => go('summary') }, 'Back to Summary'), h('h2', {}, TAB_NAME[S.tab])));
  ({ overview: (q) => overviewPanel(q, liveNo()), squads: (q) => squadsPanel(q, liveNo()), summary: livePanel, stats: statsPanel, graphs: graphsPanel, table: tablePanel, h2h: h2hPanel, scorecard: scorecardPanel, commentary: (q) => commentaryList(q, S.inn), predict: predictPanel, leaderboard: boardPanel, chat: chatPanel, ask: askPanel })[S.tab](p);
}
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
const prevBalls = () => (S.prevInn?.key === S.m.innings ? S.prevInn.balls : null);
function liveStory(p, prev) {
  if (!prev?.length) return; const no = liveNo();
  p.append(matchStory(prev, S.inn, fixtureOf(no).teams.slice().sort((x) => (x.name === battingFirst(no).name ? -1 : 1)), S.m.oversLimit, true));
}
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
function chatPanel(p) {
  const list = h('div', { class: 'chat', id: 'chatList', role: 'log', 'aria-live': 'polite', 'aria-label': 'Fan chat' });
  if (!S.chat.length && !S.sending.length) list.append(h('p', { class: 'empty' }, 'No messages yet. Start the conversation.')); else [...S.chat.slice(-60), ...S.sending].forEach((m) => list.append(bubble(m)));
  const err = h('p', { id: 'chatErr', class: 'error', role: 'alert', hidden: true, style: 'margin:0 16px 12px' });
  const input = h('input', { id: 'chatIn', maxlength: '280', placeholder: S.user ? 'Type a message' : 'Sign in to join the chat', 'aria-label': 'Chat message', 'aria-describedby': 'chatErr', autocomplete: 'off', disabled: !S.user });
  const form = h('form', { class: 'composer', onsubmit: async (e) => {
    e.preventDefault(); const text = input.value.trim(); if (!text) return; err.hidden = true;
    const t = { userId: S.user.id, name: S.user.name, text, ts: Date.now(), waiting: true }; S.sending.push(t); appendChat(t); list.scrollTop = list.scrollHeight; input.value = ''; input.removeAttribute('aria-invalid'); // shown at once
    try { const { message } = await api(`/matches/${MATCH}/chat`, { method: 'POST', body: { text } }); if (S.sending.includes(t)) sent(t, message); }
    catch (x) { sent(t, null); if (!input.value) input.value = text; input.setAttribute('aria-invalid', 'true'); err.textContent = x.status === 422 ? 'That message was blocked by moderation. Please keep it friendly.' : x.status === 429 ? `You're sending too fast. Try again in ${x.retry || 'a few'} seconds.` : x.message; err.hidden = false; }
  } }, input, S.user ? h('button', { class: 'send', type: 'submit', 'aria-label': 'Send message' }, icon('send')) : h('button', { class: 'btn primary', type: 'button', onclick: openAuth }, 'Sign in'));
  p.append(h('section', { class: 'card' }, list, err, form));
  requestAnimationFrame(() => (list.scrollTop = list.scrollHeight));
}
async function tablePanel(p) {
  const tok = S.nav, no = matchNoNow(), s = seriesOf(no), still = () => tok === S.nav && S.tab === 'table' && $('#panel') === p && matchNoNow() === no;
  p.append(skel('table')); let d; try { d = await api(`/series/${s.slug}/table`); } catch (e) { if (still()) p.replaceChildren(errBox(`Couldn't load the points table: ${e.message}`, () => { p.replaceChildren(); tablePanel(p); })); return; }
  if (still()) p.replaceChildren(...tablesOf(d, fixtureOf(no).teams.map((t) => t.name)));
}
/** In a series between two sides: the score so far, how they have done against each other, and this series' results. */
async function h2hPanel(p) {
  const tok = S.nav, no = matchNoNow(), slug = seriesOf(no).slug, still = () => tok === S.nav && S.tab === 'h2h' && $('#panel') === p && matchNoNow() === no;
  p.append(skel()); let d, vr; try { [d, vr] = await Promise.all([api(`/series/${slug}?match=${no}`), api(`/matches/${MATCH}/events/${no}/venue`)]); } catch (e) { if (still()) p.replaceChildren(errBox(`Couldn't load head to head: ${e.message}`, () => { p.replaceChildren(); h2hPanel(p); })); return; }
  if (!still()) return; const done = d.around ?? [];
  p.replaceChildren(h('h2', { class: 'h2h-title' }, h('a', { class: 'plink', href: `#/series/${slug}` }, d.name)), ...seriesScore(d), ...h2hCard(vr), subHead('This series'), ...(done.length ? [listCard(done.map((r) => liRow({ left: twoLogos(r.teams.map((t) => teamBy(t.name))), title: r.result, sub: r.teams.map((t) => `${teamBy(t.name).short} ${t.runs}/${t.wickets}`).join(' v '), right: chev(), href: `#/result/${r.matchNo}/summary` })))] : [emptyCard('No finished matches in this series yet.')]));
}
export { mountMatch, mountEvent, mountResult, renderPanel };
