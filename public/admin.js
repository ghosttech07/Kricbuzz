// The admin page at /admin. The server decides everything: this page holds no password and no token, only a cookie that scripts cannot read.
// It never opens the panel by itself: each visit starts at the sign-in form.
import { SERIES, COUNTRIES, VENUES, TEAMS, BUCKETS, PLAYER_ROLES, squadOf, registerContent, registerSeasons } from '/shared/game.js';

const $ = (s) => document.querySelector(s), num = (n) => Number(n).toLocaleString('en-US'), many = (n, w) => `${num(n)} ${w}${n === 1 ? '' : 's'}`;
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? '' : v);
  e.append(...kids.flat(2).filter((x) => x != null && x !== false)); return e; // text is always added as text, never as HTML
}
/** An icon from the set at the top of the page. */
function ic(name) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', `#i-${name}`); s.setAttribute('aria-hidden', 'true'); s.append(u); return s; }
let data = null, timer = 0, toastTimer = 0, asked = 0, turn = 0;
const toast = (t) => { clearTimeout(toastTimer); $('#toast').textContent = t; toastTimer = setTimeout(() => { $('#toast').textContent = ''; }, 3500); };
const oops = (x) => { if (!x.out) toast(x.message); };

async function api(path, method = 'GET', body) {
  let r; try { r = await fetch(`/api/admin${path}`, { method, headers: { 'content-type': 'application/json', 'x-admin-panel': '1' }, body: body && JSON.stringify(body) }); } catch { throw new Error('No connection. Check your internet and try again'); }
  const d = r.status === 204 ? null : await r.json().catch(() => null);
  if (r.status === 401 && path !== '/login') { shut('You were signed out. Sign in again.'); throw Object.assign(new Error('Signed out'), { out: true }); }
  if (!r.ok) throw new Error(d?.error?.message ?? 'Something went wrong'); return d;
}

/* ---- the door ---- */
function shut(why = '') {
  clearInterval(timer); menu(false); data = null; turn++; if ($('#dlg').open) $('#dlg').close(); $('#dlg').replaceChildren(); $('#body').replaceChildren(); // nothing stays on the page after signing out
  $('#panel').hidden = true; $('#door').hidden = false; $('#pass').value = ''; $('#why').textContent = why; $('#why').hidden = !why; $('#email').focus();
}
const hidePass = () => { $('#pass').type = 'password'; $('#eye').textContent = 'Show'; $('#eye').setAttribute('aria-pressed', 'false'); };
$('#eye').onclick = () => { if ($('#pass').type === 'text') return hidePass(); $('#pass').type = 'text'; $('#eye').textContent = 'Hide'; $('#eye').setAttribute('aria-pressed', 'true'); };
$('#login').onsubmit = async (e) => {
  e.preventDefault(); const go = $('#login .main'); go.disabled = true; $('#why').hidden = true;
  try { await api('/login', 'POST', { email: $('#email').value, password: $('#pass').value }); $('#pass').value = ''; hidePass(); await enter(); }
  catch (x) { if (!x.out) { $('#why').textContent = x.message; $('#why').hidden = false; } }
  go.disabled = false;
};
$('#out').onclick = async () => { try { await api('/logout', 'POST'); shut(); } catch (x) { oops(x); } };

/* ---- small pieces ---- */
/** A button that asks for a second tap before it does something that cannot be undone. */
function sure(label, name, ask, run) {
  return h('button', { class: 'btn ib', type: 'button', title: label, 'aria-label': `${label} ${name}`, onclick: async (e) => {
    const b = e.currentTarget;
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.classList.add('sure'); b.textContent = ask; b.setAttribute('aria-label', `${ask} ${name}`); asked = Date.now(); setTimeout(() => { delete b.dataset.sure; b.classList.remove('sure'); b.replaceChildren(ic('trash')); b.setAttribute('aria-label', `${label} ${name}`); }, 5000); return; }
    b.disabled = true; asked = 0; try { toast(await run()); await show(); } catch (x) { oops(x); b.disabled = false; }
  } }, ic('trash'));
}
const edit = (name, onclick) => h('button', { class: 'btn ib', type: 'button', title: 'Change', 'aria-label': `Change ${name}`, onclick }, ic('pencil'));
const btn = (label, onclick, name) => h('button', { class: 'btn', type: 'button', 'aria-label': name ? `${label} ${name}` : null, onclick }, label);
const now = (label, run) => btn(label, async (e) => { const b = e.currentTarget; b.disabled = true; try { toast(await run()); await show(); } catch (x) { oops(x); } b.disabled = false; });
const sw = (name, on, run) => h('button', { class: 'sw', type: 'button', role: 'switch', 'aria-checked': String(on), 'aria-label': name, onclick: async (e) => { const b = e.currentTarget, next = b.getAttribute('aria-checked') !== 'true'; b.disabled = true; try { toast(await run(next)); b.setAttribute('aria-checked', String(next)); await show(); } catch (x) { oops(x); } b.disabled = false; } });
const card = (title, ...kids) => h('section', { class: 'card' }, title ? h('h3', {}, title) : null, ...kids);
const head = (title, lead, action) => [h('div', { class: 'head' }, title === 'Overview' ? null : h('a', { class: 'back', href: '#overview', 'aria-label': 'Back to overview', title: 'Back to overview' }, ic('back')), h('h2', {}, title), action ? h('button', { class: 'btn main', type: 'button', onclick: action[1] }, ic(action[2] ?? 'plus'), action[0]) : null), lead ? h('p', { class: 'lead' }, lead) : null];
const list = (rows, empty) => (rows.length ? h('ul', { class: 'list' }, rows) : h('p', { class: 'empty' }, empty));
const li = (left, title, subs, right, cls) => h('li', { class: cls }, left, h('div', {}, h('b', {}, title), subs.filter(Boolean).map((s) => (typeof s === 'string' ? h('small', {}, s) : s))), right);
const mine = (t) => h('small', { class: 'mine' }, t);
const options = (rows, value) => rows.map(([v, t]) => h('option', { value: v, selected: String(v) === String(value) }, t));
let ids = 0; const field = (label, el) => { el.id ||= `f${++ids}`; return h('div', {}, h('label', { for: el.id }, label), el); };
const seg = (label, rows, value, pick) => h('div', { class: 'seg', role: 'group', 'aria-label': label }, rows.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === value), onclick: () => pick(v) }, t)));
const day = (ts) => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }), here = (ts) => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); // series days are UTC days; the rest is your own time
const title = (m) => `${m.teams[0].name} v ${m.teams[1].name}`, pair = (m) => h('span', { class: 'pair' }, m.teams.map((t) => h('span', {}, h('img', { src: t.logo, alt: '', width: 24, height: 24 }), t.name)));
/** Every form opens in the same window, over the list it belongs to. */
function ask(name, fields, save, run) {
  const dlg = $('#dlg'), why = h('p', { class: 'bad', role: 'alert', hidden: true }), go = h('button', { class: 'btn main', type: 'submit' }, save);
  dlg.replaceChildren(h('form', { novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); go.disabled = true; why.hidden = true;
    try { const said = await run(); dlg.close(); toast(said); await show(); } catch (x) { if (!x.out) { why.textContent = x.message; why.hidden = false; } }
    go.disabled = false;
  } }, h('h2', { id: 'dlgTitle' }, name), fields, why, h('div', { class: 'foot' }, btn('Cancel', () => dlg.close()), go)));
  dlg.showModal();
}

/* ---- the sections. Each returns what to draw; `live` ones are drawn again every 5 seconds ---- */
const both = (t) => COUNTRIES.has(t);
const groups = () => [{ name: 'Countries, men', teams: [...COUNTRIES].filter((t) => !t.women) }, { name: 'Countries, women', teams: [...COUNTRIES].filter((t) => t.women) }, ...SERIES.filter((s) => !s.custom && s.hasTable && !s.teams.some(both)).map((s) => ({ name: s.name, teams: s.teams }))];

function overview() {
  const d = data, c = d.counts, hr = Math.floor(d.uptimeSec / 3600), mi = Math.floor(d.uptimeSec / 60) % 60;
  const tile = ([n, t]) => h('div', {}, h('b', {}, num(n)), h('span', {}, t)), row = ([k, v, ok]) => h('div', {}, h('dt', {}, k), h('dd', { class: ok == null ? null : ok ? 'yes' : 'no' }, v)), l = d.live;
  return [head('Overview'), card(null, h('div', { class: 'tiles' }, [[d.fansOnline, 'Watching now'], [c.members, 'Members'], [c.joinedToday, 'Joined today'], [c.joinedWeek, 'Joined this week'], [c.predictions, 'Predictions'], [c.tickets, 'Ticket bookings']].map(tile))),
    h('div', { class: 'duo' }, card(null, h('div', { class: 'live' }, h('h3', {}, 'Live now'), h('small', {}, `${l.competition}, match ${l.matchNo}`)), h('div', { class: 'sides' }, l.teams.map((t) => h('div', {}, h('img', { src: t.logo, alt: '', width: 48, height: 48 }), h('b', {}, t.name)))), h('p', { class: 'score' }, l.score), h('div', { class: 'row3' }, [1, 6, 30].map((n) => now(n === 1 ? 'Bowl 1 ball' : `Bowl ${n}`, async () => `${many((await api('/bowl', 'POST', { balls: n })).bowled, 'ball')} bowled`)))),
    card('Is everything on?', h('dl', {}, [['Live match', `Running, ball ${num(d.lastSeq)}`, true], ['Server running for', hr ? `${hr} h ${mi} min` : `${mi} min`], ['AI models', d.ai.length ? `${d.ai.filter((x) => x.ready).length} of ${d.ai.length} ready` : 'No key set', d.ai.some((x) => x.ready)], ['Voice (Sarvam)', d.voice ? 'On' : 'No key set', !!d.voice], ['Backup (Redis)', d.backup ? 'On' : 'Not set up', !!d.backup], ['Wrong admin sign-ins today', num(d.wrongTries)]].map(row))))];
}

function matches() {
  return [head('Matches', 'The next 20 matches. The live one cannot be removed.', ['Add match', addMatch]), card(null, list(data.upcoming.map((m) => li(null, pair(m), [`Match ${m.matchNo}, ${m.competition}`, m.venue, m.added ? mine('Added by you') : null, m.booked ? `${many(m.booked, 'seat')} booked` : null],
    sure('Remove', title(m), m.booked ? `Cancel ${many(m.booked, 'seat')}?` : 'Remove?', async () => { const r = await api(`/matches/${m.matchNo}`, 'DELETE'); return r.cancelled ? `Match removed, ${many(r.cancelled, 'booking')} cancelled` : 'Match removed'; })))))];
}
function addMatch() {
  const all = [...groups(), ...SERIES.filter((s) => s.custom).map((s) => ({ name: s.name, teams: s.teams, series: s.slug }))], sel = () => h('select');
  const comp = sel(), home = sel(), away = sel(), venue = sel(), at = sel(), g = () => all[comp.value];
  const fillAway = () => away.replaceChildren(...options(g().teams.filter((t) => t.slug !== home.value).map((t) => [t.slug, t.name]), away.value)), fill = () => { home.replaceChildren(...options(g().teams.map((t) => [t.slug, t.name]))); fillAway(); };
  comp.append(...options(all.map((x, i) => [i, x.name]))); venue.append(...options(VENUES.map((v) => [v.name, `${v.name}, ${v.city}`]))); at.append(...options(data.upcoming.map((m, i) => [m.matchNo, i ? `After ${title(data.upcoming[i - 1])}` : 'Next, after the live match'])));
  comp.onchange = fill; home.onchange = fillAway; fill();
  ask('Add a match', [field('Competition', comp), h('div', { class: 'two' }, field('Team', home), field('Against', away)), field('Ground', venue), field('When', at)], 'Add match', async () => `Added: ${title((await api('/matches', 'POST', { home: home.value, away: away.value, venue: venue.value, at: Number(at.value), ...(g().series ? { series: g().series } : {}) })).match)}`);
}

async function series() {
  const { series: all } = await api('/series'), row = (s) => li(null, s.name, [`${many(s.teams, 'team')}, ${day(s.start)} to ${day(s.end)}`, s.yours ? mine('Added by you') : null, s.off ? 'Taken off the app' : null],
    s.off ? now('Put back', async () => { await api(`/series/${s.slug}/back`, 'POST'); return `${s.name} is back`; }) : sure('Remove', s.name, 'Remove?', async () => { const r = await api(`/series/${s.slug}`, 'DELETE'); return r.cancelled ? `Series removed, ${many(r.cancelled, 'booking')} cancelled` : 'Series removed'; }), s.off ? 'dim' : null);
  const on = all.filter((s) => s.on && !s.off), soon = all.filter((s) => !s.on && !s.off), off = all.filter((s) => s.off);
  return [head('Series', 'A series that is on now gets matches straight away. Removing one also removes its coming matches.', ['Add series', addSeries]), card('On now', list(on.map(row), 'No series is on.')), off.length ? card('Taken off', list(off.map(row))) : null, card('Coming up', list(soon.map(row), 'Nothing planned.'))];
}
function addSeries() {
  const name = h('input', { maxlength: 40, autocomplete: 'off' }), host = h('select', {}, options([...new Set(VENUES.map((v) => v.country))].sort().map((c) => [c, c]), 'India')), iso = (t) => new Date(t).toLocaleDateString('en-CA');
  const start = h('input', { type: 'date', value: iso(Date.now()) }), end = h('input', { type: 'date', value: iso(Date.now() + 14 * 86400000) }), chosen = new Map(), all = groups(), from = h('select', {}, options(all.map((g, i) => [i, g.name]))), box = h('div', { class: 'teams', role: 'group', 'aria-label': 'Teams' }), said = h('p', { class: 'note', 'aria-live': 'polite' });
  const tell = () => { said.textContent = chosen.size ? `${many(chosen.size, 'team')}: ${[...chosen.values()].join(', ')}` : 'Choose 2 teams for a tour, or 3 or more for a tournament with a points table.'; };
  const fill = () => box.replaceChildren(...all[from.value].teams.map((t) => h('label', {}, h('input', { type: 'checkbox', checked: chosen.has(t.slug), onchange: (e) => { if (e.target.checked) chosen.set(t.slug, t.name); else chosen.delete(t.slug); tell(); } }), t.name)));
  from.onchange = fill; fill(); tell();
  ask('Add a series', [field('Name', name), h('div', { class: 'two' }, field('First day', start), field('Last day', end)), field('Host country', host), field('Teams from', from), box, said], 'Add series', async () => `${(await api('/series', 'POST', { name: name.value, host: host.value, teams: [...chosen.keys()], start: start.value, end: end.value })).series.name} added`);
}

let squad = 'india';
function players() {
  const t = TEAMS.find((x) => x.slug === squad), url = `/squads/${t.slug}/players`, one = (n) => `${url}/${encodeURIComponent(n)}`, all = squadOf(t), first = new Set(t.players);
  const pick = h('select', { 'aria-label': 'Team', onchange: (e) => { squad = e.target.value; show(); } }, groups().map((g) => h('optgroup', { label: g.name }, options(g.teams.map((x) => [x.slug, x.name]), squad))));
  const open = (p) => {
    const name = h('input', { maxlength: 30, autocomplete: 'off', value: p?.name ?? '' }), role = h('select', {}, options(PLAYER_ROLES.map((r) => [r, r]), p?.role)), fixed = p && first.has(p.name);
    ask(p ? 'Change player' : `Add a player to ${t.name}`, [field('Name', name), fixed ? h('p', { class: 'note' }, 'The new name also replaces the old one in past scorecards.') : field('Plays as', role), p ? null : h('p', { class: 'note' }, 'The player joins the squad on the team page. Simulated matches go on with the players they already have.')], p ? 'Save' : 'Add player',
      async () => { await api(p ? one(p.name) : url, p ? 'PUT' : 'POST', { name: name.value, role: role.value }); return p ? 'Player saved' : `${name.value.trim()} added to ${t.name}`; });
  };
  return [head('Players', 'Everyone who plays for the team.', ['Add player', () => open()]), pick,
    card(`${t.name}, ${many(all.length, 'player')}`, list(all.map((p) => li(null, p.name, [p.role, first.has(p.name) ? null : mine('Added by you')], h('div', { class: 'acts' }, edit(p.name, () => open(p)), sure('Remove', p.name, 'Remove?', async () => { const { instead } = await api(one(p.name), 'DELETE'); return instead ? `${p.name} removed. ${instead} takes the place` : `${p.name} removed`; }))))))];
}

let rk = { side: 'men', kind: 'teams' };
async function rankings() {
  const { side, kind } = rk, { list: rows } = await api(`/rankings/${side}/${kind}`), women = side === 'women', set = (name, rating) => api(`/rankings/${side}/${kind}`, 'PUT', { name, rating });
  const names = kind === 'teams' ? [...COUNTRIES].filter((t) => t.women === women).map((t) => [t.name, t.name]) : TEAMS.filter((t) => t.women === women).flatMap((t) => t.players.map((n) => [n, `${n}, ${t.name}`])).sort((a, b) => a[1].localeCompare(b[1]));
  const change = (row) => { const who = h('select', { disabled: !!row }, options(names, row?.name)), pts = h('input', { type: 'number', min: 1, max: 1000, step: 1, inputmode: 'numeric', value: row?.rating ?? '' }); ask(row ? `Points for ${row.name}` : 'Set points', [row ? null : field(kind === 'teams' ? 'Team' : 'Player', who), field('Points, 1 to 1000', pts)], 'Save', async () => { await set(row?.name ?? who.value, pts.value === '' ? 0 : Number(pts.value)); return 'Ranking updated'; }); };
  return [head('Rankings', 'Rankings are worked out from the matches. Set the points yourself to move a team or player.', ['Set points', () => change(), 'pencil']), h('div', { class: 'pick' }, seg('Men or women', [['men', 'Men'], ['women', 'Women']], side, (v) => { rk.side = v; show(); }), h('select', { 'aria-label': 'Ranking', onchange: (e) => { rk.kind = e.target.value; show(); } }, options([['teams', 'Teams'], ['batting', 'Batting'], ['bowling', 'Bowling'], ['allRounders', 'All-rounders']], kind))),
    card(null, list(rows.map((x) => li(h('span', { class: 'num' }, x.rank), x.name, [[x.team, x.note].filter(Boolean).join(', '), x.set ? mine('Set by you') : null], [h('span', { class: 'pts' }, num(x.rating)), h('div', { class: 'acts' }, edit(x.name, () => change(x)), x.set ? now('Undo', async () => { await set(x.name, null); return 'Back to the worked-out points'; }) : null)])), 'Nobody is ranked here yet.'))];
}

async function news() {
  const d = await api('/news');
  const write = (p) => { const t = h('input', { maxlength: 120, value: p?.title ?? '' }), s = h('textarea', { maxlength: 1200 }, p?.summary ?? ''); ask(p ? 'Change story' : 'Write a story', [field('Headline', t), field('Story', s)], p ? 'Save' : 'Publish', async () => { await api(p ? `/news/${p.id}` : '/news', p ? 'PUT' : 'POST', { title: t.value, summary: s.value }); return p ? 'Story saved' : 'Story published'; }); };
  return [head('News', 'Your stories come first on the News page. The automatic ones are written from the matches.', ['Write story', () => write(), 'pencil']),
    card('Your stories', list(d.posts.map((p) => li(null, p.title, [p.summary.length > 140 ? `${p.summary.slice(0, 140)}…` : p.summary, here(p.ts)], h('div', { class: 'acts' }, edit(p.title, () => write(p)), sure('Remove', p.title, 'Remove?', async () => { await api(`/news/${p.id}`, 'DELETE'); return 'Story removed'; })))), 'You have not written any yet.')),
    card('Automatic stories', list(d.auto.map((a) => li(null, a.title, [a.tag, a.hidden ? 'Hidden from fans' : null], sw(`Show ${a.title}`, !a.hidden, async (on) => { await api(`/news/${a.id}/hide`, 'PUT', { hidden: !on }); return on ? 'Story shown' : 'Story hidden'; }), a.hidden ? 'dim' : null))))];
}

const KINDS = [['recap', 'Written recap'], ['en', 'Spoken summary, English'], ['hi', 'Spoken summary, Hindi'], ['kn', 'Spoken summary, Kannada'], ['te', 'Spoken summary, Telugu'], ['ta', 'Spoken summary, Tamil']], BY = { you: 'Written by you', ai: 'Written by AI', 'built-in': 'Written from the scorecard' };
async function reports() {
  const { reports: rows } = await api('/reports');
  return [head('AI reports', 'What fans read and hear after a match. Correct the words, or have them written again.'), card(null, list(rows.map((r) => li(null, pair(r), [r.result, r.by === 'you' ? mine(BY.you) : BY[r.by]], btn('Open', () => openReport(r), title(r)))), 'The first report comes when a match ends.'))];
}
async function openReport(r) {
  const kind = h('select', {}, options(KINDS)), text = h('textarea', { maxlength: 3000, style: 'min-height:260px' }), by = h('p', { class: 'note', 'aria-live': 'polite' }); let want = 0;
  const fill = async (get) => { const me = ++want; by.textContent = 'Loading…'; text.disabled = again.disabled = true; try { const d = await get(`/reports/${r.matchNo}/${kind.value}`); if (me !== want) return; text.value = d.text; by.textContent = BY[d.by]; } catch (x) { if (me === want) by.textContent = x.message; } text.disabled = again.disabled = false; };
  const again = btn('Write it again', () => fill((p) => api(`${p}/again`, 'POST'))); kind.onchange = () => fill((p) => api(p));
  ask(title(r), [field('Report', kind), field('Text', text), by, again], 'Save my text', async () => { await api(`/reports/${r.matchNo}/${kind.value}`, 'PUT', { text: text.value }); return 'Report saved'; }); fill((p) => api(p));
}

async function predictions() {
  const d = await api('/predictions'), all = (c) => Object.values(c).reduce((a, b) => a + b, 0), o = d.open, n = o ? all(o.counts) : 0;
  return [head('Predictions', 'What fans think the next over will bring. Totals only, never who picked what.'),
    card(o ? `${o.team}, over ${o.over + 1}` : 'Next over', o ? [h('div', { class: 'bars' }, BUCKETS.map((k) => h('div', {}, h('span', {}, `${k} runs`), h('u', {}, h('i', { style: `width:${n ? (100 * o.counts[k]) / n : 0}%` })), h('b', {}, o.counts[k])))), h('p', { class: 'note' }, n ? `${many(n, 'prediction')} so far` : 'No predictions for this over yet')] : h('p', { class: 'empty' }, 'The next innings opens for predictions soon.')),
    card('Finished overs', list(d.recent.map((x) => li(null, `${x.team}, over ${x.over + 1}`, [`Match ${x.matchNo}, ${x.runs} runs`], h('span', { class: 'pts' }, `${x.counts[x.actual]} of ${all(x.counts)} right`))), 'No finished predictions yet.')),
    card('Leaderboard', list(d.top.map((x, i) => li(h('span', { class: 'num' }, i + 1), x.name, [many(x.predictions, 'prediction')], h('span', { class: 'pts' }, many(x.points, 'point')))), 'Nobody has predicted yet.'))];
}
const chat = () => [head('Fan chat', 'The newest 30 messages. A removed message disappears for everyone.'), card(null, list(data.chat.map((m) => li(null, m.name, [h('small', { 'data-id': m.id }, m.text)], sure('Remove', `the message from ${m.name}`, 'Remove?', async () => { await api(`/chat/${m.id}`, 'DELETE'); return 'Message removed'; }))), 'No messages yet.'))];

async function members() {
  let got = (await api('/members')).members, q = '', typing = 0; const box = h('div'), more = btn('Show more', () => find(true).catch(oops)), input = h('input', { type: 'search', placeholder: 'Find by name', 'aria-label': 'Find a member by name', maxlength: 50, oninput: () => { clearTimeout(typing); typing = setTimeout(() => find().catch(oops), 250); } });
  const draw = (last) => { more.hidden = last < 30; box.replaceChildren(list(got.map((m) => li(null, m.name, [m.role === 'admin' ? 'Admin' : `Joined ${here(m.createdAt)}`], m.role === 'admin' ? null : sure('Remove', m.name, 'Delete account?', async () => { await api(`/members/${m.id}`, 'DELETE'); return `${m.name} removed`; }))), 'Nobody by that name.')); };
  async function find(next = false) { q = input.value.trim(); const mineQ = q, d = await api(`/members?q=${encodeURIComponent(q)}${next && got.length ? `&before=${got.at(-1).id}` : ''}`); if (mineQ !== q) return; got = next ? [...got, ...d.members] : d.members; draw(d.members.length); }
  draw(got.length); return [head('Members', 'Emails, phone numbers and photos are private, so they are never shown here. Removing a member deletes everything in the account.'), input, card(null, box), more];
}

const PARTS = [['news', 'News', 'The News page'], ['play', 'Predictions and leaderboard', 'The Play page and the Predict button'], ['chat', 'Fan chat', 'Chat in the live match'], ['ask', 'Ask AI', 'Questions about the match'], ['tickets', 'Ticket booking', 'Tickets already booked stay in Account'], ['rankings', 'ICC rankings', 'The rankings pages'], ['tests', 'Test matches', 'Tests on the Matches and Series pages'], ['recap', 'AI match recap', 'The written recap of a finished match'], ['voice', 'AI match summary', 'The spoken summary in five languages']];
const parts = () => [head('Show and hide', 'Switch a part of the app off and it disappears for fans at once. Nothing is deleted.'), card(null, h('ul', { class: 'list' }, PARTS.map(([k, name, sub]) => { const on = !data.content.hidden.includes(k); return li(null, name, [sub], sw(name, on, async (next) => { await api(`/sections/${k}`, 'PUT', { on: next }); return `${name} ${next ? 'shown' : 'hidden'}`; })); })))];

const MENU = [['', [['overview', 'Overview', overview, 'home', true]]], ['Cricket', [['matches', 'Matches', matches, 'matches', true], ['series', 'Series', series, 'trophy'], ['players', 'Players', players, 'user'], ['rankings', 'Rankings', rankings, 'rank']]], ['Content', [['news', 'News', news, 'news'], ['reports', 'AI reports', reports, 'doc']]], ['Fans', [['predictions', 'Predictions', predictions, 'target', true], ['chat', 'Fan chat', chat, 'chat', true], ['members', 'Members', members, 'people']]], ['App', [['parts', 'Show and hide', parts, 'eye']]]];
const PAGES = MENU.flatMap(([, p]) => p), page = () => PAGES.find(([k]) => k === location.hash.slice(1)) ?? PAGES[0];
$('#links').append(...MENU.flatMap(([g, p]) => [g ? h('p', {}, g) : null, ...p.map(([k, t, , icon]) => h('a', { href: `#${k}`, onclick: () => go(k) }, ic(icon), t))]).filter(Boolean));
/** On a phone the menu slides over the page, wherever the page is scrolled. On a wide screen it is always there. */
function menu(open) {
  const was = $('#nav').classList.contains('open'); if (was === open) return;
  $('#nav').classList.toggle('open', open); $('#menu').setAttribute('aria-expanded', String(open)); $('#shade').hidden = !open; $('#body').inert = open; document.documentElement.classList.toggle('still', open);
  if (open) ($('#links [aria-current]') ?? $('#shutMenu')).focus({ preventScroll: true }); else $('#menu').focus({ preventScroll: true });
}
$('#menu').onclick = () => menu(true); $('#shutMenu').onclick = $('#shade').onclick = () => menu(false);
addEventListener('keydown', (e) => { if (e.key === 'Escape') menu(false); });
matchMedia('(min-width:900px)').addEventListener('change', () => menu(false));
/** A tap in the menu always lands on that section, also when it is the one already open. */
function go(k) { menu(false); if (page()[0] === k) { scrollTo(0, 0); show().catch(trouble); } }
const mark = () => { for (const a of $('#links').querySelectorAll('a')) if (a.hash === `#${page()[0]}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); };

async function load() { data = await api('/overview'); registerContent(data.content); registerSeasons(data.seasons); }
/** Draws the section that is open. A slower answer for a section that was left is dropped. */
async function show(fresh = true, quiet = false) {
  const me = ++turn, [, , draw] = page(); if (fresh) await load(); const got = await draw(); if (me !== turn || !data) return;
  mark(); const next = got.flat().filter(Boolean); if (quiet && next.map((x) => x.outerHTML).join('') === $('#body').innerHTML) return; // nothing new, so nothing flickers
  const y = scrollY, was = document.activeElement, at = $('#body').contains(was) ? [...$('#body').querySelectorAll('button,select,input')].indexOf(was) : -1;
  $('#body').replaceChildren(...next); if (at >= 0) $('#body').querySelectorAll('button,select,input')[at]?.focus({ preventScroll: true }); scrollTo(0, y); // drawing again keeps the place and the focus
}
const trouble = (x) => { if (!x.out && data) $('#body').replaceChildren(card(null, h('p', { class: 'bad', role: 'alert' }, x.message), h('div', { class: 'row3' }, btn('Try again', () => show().catch(trouble))))); };
addEventListener('hashchange', () => { if (!data) return; menu(false); asked = 0; mark(); const slow = setTimeout(() => $('#body').replaceChildren(h('p', { class: 'empty', role: 'status' }, 'Loading…')), 300); show().then(() => { scrollTo(0, 0); $('#body').focus({ preventScroll: true }); }).catch(trouble).finally(() => clearTimeout(slow)); });
async function enter() {
  await load(); $('#door').hidden = true; $('#panel').hidden = false; await show(false).catch(trouble);
  clearInterval(timer); timer = setInterval(() => { if (!document.hidden && page()[4] && !$('#dlg').open && Date.now() - asked > 5000) show(true, true).catch((x) => { if (!x.out) toast(x.message); }); }, 5000); // not while a form is open or a "Remove?" button is waiting
}
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); }); // the Back button must not bring a signed-out panel back
$('#door').hidden = false; $('#email').focus();
