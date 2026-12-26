// Series, teams, players, rankings, Tests, the real match, news and Play. Loaded when one of them is opened, or a moment after the start.
import { S, following, syncPush, toast, followingP, h, tr, nowText, yearOf, dayMonth, avatar, teamBy, $, miniScore, skel, api, errBox, footNote, off, subHead, testsOn, resultCard, emptyCard, testCard, testDates, testBadge, testRows, testLine, icon, realSides, teamBox, badgeEl, card, liveNo, liveCard, setTitle, plural, RANKS, formatsOf, WORDS, waiting, loadBoard, loadPreds } from '/app.js';
import { flag } from '/flags.js';
import { createGraphs } from '/graphs.js';
import { logoImg, liRow, val, crest, pageHead, listCard, segBar, seriesScore, tilesCard, num, formDots, plink, scorecardCards, kvRows, commentaryList, batTable, bowlTable, ballEl, commentaryRow, twoLogos, chev, tablesOf, squadList, drawn, rolePill, askPanel, predictPanel, boardPanel } from '/pages/shared.js';
import { face as portrait } from '/pictures.js';
import { realState, upTo, realCard, REAL } from '/real.js';
import { SERIES, calendar, testCalendar, seriesOn, TEAMS, TEST_SERIES, seriesOf, fixtureOf, seriesBySlug, squadOf } from '/shared/game.js';
function toggleFollow(t) {
  S.follow = following(t.slug) ? S.follow.filter((x) => x !== t.slug) : [...S.follow, t.slug];
  localStorage.setItem('kb_follow', JSON.stringify(S.follow)); if (S.prefs.mine) syncPush(); toast(following(t.slug) ? `Following ${t.name}` : `Unfollowed ${t.name}`);
}
function toggleFollowP(name) {
  S.followP = followingP(name) ? S.followP.filter((x) => x !== name) : [...S.followP, name].slice(-50);
  localStorage.setItem('kb_follow_p', JSON.stringify(S.followP)); if (S.prefs.mine) syncPush(); toast(followingP(name) ? `Following ${name}` : `Unfollowed ${name}`);
}
/** One Follow button for teams and players. In a list (after is set) a followed one is just the star, to leave room for the text. */
function followBtn(name, is, toggle, after) {
  const b = h('button', { class: 'btn follow', type: 'button', 'aria-label': `Follow ${name}`, onclick: () => { toggle(); paint(); after?.(); } });
  const paint = () => { b.setAttribute('aria-pressed', String(is())); b.textContent = is() ? (after ? '★' : `★ ${tr('Following')}`) : tr('Follow'); }; paint(); return b;
}
const nowEl = (slug) => { const t = nowText(slug); return h('span', { class: `who-now${t.live ? ' on' : ''}`, 'data-team': slug }, t.text); };
const datesOf = (x) => (yearOf(x.start) === yearOf(x.end) ? `${dayMonth(x.start)} – ${dayMonth(x.end)}` : `${dayMonth(x.start, true)} – ${dayMonth(x.end, true)}`);
const statFace = (d, c, x) => { const logo = d.teams.find((t) => t.name === (c.group === 'Team' ? x?.name : x?.team))?.logo; return c.group === 'Team' && logo ? logoImg(logo) : x ? avatar(x.name, c.group === 'Bowling' ? 0 : 1) : h('span', { class: 'pav none', 'aria-hidden': 'true' }, '–'); };
const leaderRow = (d, c) => { const x = c.rows[0]; return liRow({ left: statFace(d, c, x), title: x ? x.name : 'No one yet', sub: c.title, right: val(x ? x.value : '–'), href: `#/series/${d.slug}/stats/${c.key}` }); };
const crestLi = (name) => { const t = teamBy(name); return t ? logoImg(t.logo) : avatar(name, 0); };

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
const GROUPS = ['Batting', 'Bowling', 'Team'];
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
const testLink = (e) => { const t = [e.home, e.away].map((x) => TEAMS.find((y) => y.slug === x)); return liRow({ left: h('span', { class: 'li-logos' }, t.map((x) => logoImg(x.logo, 30))), title: e.name, sub: datesOf(e), right: h('span', { class: `s-state ${seriesState(e)[0]}` }, seriesState(e)[1]), href: `#/tests/${e.slug}/${e.year}` }); };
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
  const v = $('#view'), tok = S.nav; clearTimeout(testTimer); if (!quiet) { S.testInn = null; v.replaceChildren(pageHead('Test match'), skel(), skel('table')); }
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
let realData = null, realTimer = 0;
 const realAt = { seq: 0, speed: 0, tab: 'live', inn: null };
async function realView() {
  const v = $('#view'), tok = S.nav; clearTimeout(realTimer); v.replaceChildren(pageHead('Real match'), skel(), skel('table'));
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
  v.replaceChildren(head, seg, skel('rows'));
  let d, tables; try { [d, tables] = await Promise.all([api(`/series/${slug}`), tab === 'table' ? api(`/series/${slug}/table`) : null]); } catch (e) { if (tok === S.nav) v.replaceChildren(head, seg, failBox('the series', () => seriesView(slug, tab, key))(e)); return; }
  if (tok !== S.nav) return;
  const body = tab === 'table' ? tablesOf(tables) : tab === 'overview' ? seriesOverview(d) : tab === 'stats' ? seriesStats(d, key) : tab === 'teams' ? [h('div', { class: 'team-grid' }, d.teams.map((t) => teamTile(t)))] : seriesMatches(d);
  v.replaceChildren(head, seg, ...body.filter(Boolean));
}
async function teamView(slug) {
  const v = $('#view'), tok = S.nav; v.replaceChildren(pageHead('Team'), skel('text'), skel('rows'));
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
    const lists = failed ? [failBox(`trending ${word}`, get)(failed)] : !hot ? [skel('rows')] : [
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
  const v = $('#view'), tok = S.nav; v.replaceChildren(pageHead('Player'), skel('text'), skel('table'));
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
export { seriesListView, seriesView, testView, testSeriesView, realView, rankingsView, peopleView, teamView, playerView, newsView, playView, askView };
