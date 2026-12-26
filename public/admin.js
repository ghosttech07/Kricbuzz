// The admin page at /admin. The server decides everything: this page holds no password and no token, only a cookie that scripts cannot read.
// It never opens the panel by itself: each visit starts at the sign-in form.
import { LOOK, shades, readable, SERIES, COUNTRIES, VENUES, TEAMS, BUCKETS, PLAYER_ROLES, squadOf, registerContent, registerSeasons } from '/shared/game.js';

const $ = (s) => document.querySelector(s), num = (n) => Number(n).toLocaleString('en-US'), many = (n, w) => `${num(n)} ${w}${n === 1 ? '' : 's'}`;
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? '' : v);
  e.append(...kids.flat(2).filter((x) => x != null && x !== false)); return e; // text is always added as text, never as HTML
}
/** An icon from the set at the top of the page. */
function ic(name) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', `#i-${name}`); s.setAttribute('aria-hidden', 'true'); s.append(u); return s; }
let data = null, timer = 0, toastTimer = 0, pressed = 0, turn = 0;
const toast = (t) => { clearTimeout(toastTimer); $('#toast').textContent = t; toastTimer = setTimeout(() => { $('#toast').textContent = ''; }, 3500); };
const oops = (x) => { if (!x.out) toast(x.message); };

async function api(path, method = 'GET', body) {
  let r; try { r = await fetch(`/api/admin${path}`, { method, headers: { 'content-type': 'application/json', 'x-admin-panel': '1' }, body: body && JSON.stringify(body) }); } catch { throw Object.assign(new Error('No connection. Check your internet and try again'), { known: true }); }
  const d = r.status === 204 ? null : await r.json().catch(() => null);
  if (r.status === 401 && d?.error?.code === 'unauthorized') { shut('You were signed out. Sign in again.'); throw Object.assign(new Error('Signed out'), { out: true }); }
  if (!r.ok) throw Object.assign(new Error(d?.error?.message ?? 'Something went wrong'), { code: d?.error?.code, known: true }); return d;
}

/* A fault in this page goes to the error list too, without anything about who it was. */
const report = (e) => { if (e && !e.known && !e.out && e.name !== 'AbortError' && !/fetch/i.test(e.message ?? '')) fetch('/api/errors', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message: `Admin page, ${e.name ?? 'Error'}: ${e.message ?? e}`, stack: e.stack }) }).catch(() => {}); };
addEventListener('error', (e) => report(e.error)); addEventListener('unhandledrejection', (e) => report(e.reason));

/** Says under a box what is wrong with it. It goes as soon as the person types. */
function wrong(input, text) {
  const id = `${input.id}Err`; document.getElementById(id)?.remove(); if (!text) { input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby'); return; }
  (input.closest('.pass') ?? input).after(h('span', { class: 'f-err', id }, ic('warn'), h('span', {}, text))); input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', id); input.addEventListener('input', () => wrong(input, ''), { once: true });
}
/** Puts what the server refused under the box it is about, found by its label. Gives back whether there was one. */
function pin(form, text) {
  const hit = [...form.querySelectorAll('label[for]')].map((l) => [document.getElementById(l.htmlFor), l.textContent.toLowerCase().split(/[\s,(]+/).filter((w) => w.length > 3)]).find(([el, words]) => el?.matches('input:not([type=color]),textarea,select') && words.some((w) => text.toLowerCase().includes(w)));
  if (!hit) return false; wrong(hit[0], text); hit[0].focus(); return true;
}

/* ---- the door ---- */
function shut(why = '') {
  clearInterval(timer); data = null; turn++; if ($('#dlg').open) $('#dlg').close(); $('#dlg').replaceChildren(); $('#body').replaceChildren(); // nothing stays on the page after signing out
  $('#panel').hidden = true; $('#door').hidden = false; $('#pass').value = ''; $('#second').hidden = true; $('#code').value = ''; for (const x of ['#email', '#pass', '#code']) wrong($(x), ''); $('#why').textContent = why; $('#why').hidden = !why; $('#email').focus();
}
const hidePass = () => { $('#pass').type = 'password'; $('#eye').textContent = 'Show'; $('#eye').setAttribute('aria-pressed', 'false'); };
$('#eye').onclick = () => { if ($('#pass').type === 'text') return hidePass(); $('#pass').type = 'text'; $('#eye').textContent = 'Hide'; $('#eye').setAttribute('aria-pressed', 'true'); };
$('#login').onsubmit = async (e) => {
  e.preventDefault(); $('#why').hidden = true; const bad = [[$('#email'), /^\S+@\S+\.\S+$/.test($('#email').value.trim()) ? '' : 'Enter the admin email address'], [$('#pass'), $('#pass').value ? '' : 'Enter the admin password'], [$('#code'), $('#second').hidden || $('#code').value.trim() ? '' : 'Type the 6 digits the app shows, or a backup code']].filter(([x, t]) => { wrong(x, t); return t; }); if (bad.length) return bad[0][0].focus();
  const go = $('#login .main'); go.disabled = true;
  try { await api('/login', 'POST', { email: $('#email').value, password: $('#pass').value, ...($('#second').hidden ? {} : { code: $('#code').value }) }); $('#pass').value = $('#code').value = ''; $('#second').hidden = true; hidePass(); await enter(); }
  catch (x) { if (x.code === 'code_needed') { $('#second').hidden = false; $('#code').focus(); } else if (x.code === 'invalid_code') { wrong($('#code'), x.message); $('#code').focus(); } else if (!x.out) { $('#why').textContent = x.message; $('#why').hidden = false; } }
  go.disabled = false;
};
$('#out').onclick = async () => { try { await api('/logout', 'POST'); shut(); } catch (x) { oops(x); } };

/* ---- small pieces ---- */
/** A bin that says in full what will happen, and only does it after a clear yes. */
function sure(label, name, what, run, yes = 'Remove') {
  return h('button', { class: 'btn ib', type: 'button', title: label, 'aria-label': `${label} ${name}`, onclick: () => ask(`${label} ${name}?`, h('p', { class: 'lead' }, what), yes, run) }, ic('trash'));
}
const edit = (name, onclick) => h('button', { class: 'btn ib', type: 'button', title: 'Change', 'aria-label': `Change ${name}`, onclick }, ic('pencil'));
const btn = (label, onclick, name) => h('button', { class: 'btn', type: 'button', 'aria-label': name ? `${label} ${name}` : null, onclick }, label);
const now = (label, run) => btn(label, async (e) => { const b = e.currentTarget; b.disabled = true; try { toast(await run()); await show(); } catch (x) { oops(x); } b.disabled = false; });
const sw = (name, on, run) => h('button', { class: 'sw', type: 'button', role: 'switch', 'aria-checked': String(on), 'aria-label': name, onclick: async (e) => { const b = e.currentTarget, next = b.getAttribute('aria-checked') !== 'true'; b.disabled = true; try { toast(await run(next)); b.setAttribute('aria-checked', String(next)); await show(); } catch (x) { oops(x); } b.disabled = false; } });
const card = (title, ...kids) => h('section', { class: 'card' }, title ? h('h3', {}, title) : null, ...kids);
const head = (title, lead, action) => [h('div', { class: 'head' }, h('h2', {}, title), action ? h('button', { class: 'btn main', type: 'button', onclick: action[1] }, ic(action[2] ?? 'plus'), action[0]) : null), lead ? h('p', { class: 'lead' }, lead) : null];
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
    try { const said = await run(); dlg.close(); toast(said); await show(); } catch (x) { if (!x.out && !pin(dlg, x.message)) { why.textContent = x.message; why.hidden = false; } }
    go.disabled = false;
  } }, h('h2', { id: 'dlgTitle' }, name), fields, why, h('div', { class: 'foot' }, btn('Cancel', () => dlg.close()), go)));
  dlg.showModal();
}

/* ---- the sections. Each returns what to draw; `live` ones are drawn again every 5 seconds ---- */
const both = (t) => COUNTRIES.has(t);
const groups = () => [{ name: 'Countries, men', teams: [...COUNTRIES].filter((t) => !t.women) }, { name: 'Countries, women', teams: [...COUNTRIES].filter((t) => t.women) }, ...SERIES.filter((s) => !s.custom && s.hasTable && !s.teams.some(both)).map((s) => ({ name: s.name, teams: s.teams }))];

/** Jobs the search on Home can open straight away: words to look for, the section, and the form. */
const JOBS = [['Add a match', 'matches', () => addMatch(), 'new fixture'], ['Write a story', 'news', () => writeStory(), 'new article post'], ['Add a player', 'players', () => openPlayer(), 'new squad team'], ['Add a series', 'series', () => addSeries(), 'new tournament tour cup'], ['Set ranking points', 'rankings', null, 'icc'], ['Pause or start the match', 'live', null, 'stop play resume'], ['Bowl a ball by hand', 'live', null, 'simulate over'], ['Change the match speed', 'live', null, 'slow fast'], ['Stop a fan from chatting', 'members', null, 'mute block ban'], ['Delete a member', 'members', null, 'remove account ban'], ['Cancel ticket bookings', 'tickets', null, 'seats refund'], ['Check the AI models', 'system', null, 'gemini groq key limit'], ['Show a feature to some fans first', 'parts', null, 'flag rollout percent test'], ['See what failed', 'errors', null, 'crash bug fault'], ['Sign out on every device', 'security', null, 'log out session']];
const ago = (ts) => { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : here(ts); };
const changes = (n) => (data.log.length ? h('ul', { class: 'list log' }, data.log.slice(0, n).map((x) => h('li', {}, h('div', {}, h('b', {}, x.text)), h('time', {}, ago(x.ts))))) : h('p', { class: 'empty' }, 'Nothing has been changed yet.'));
const setRun = (next, said) => async () => { await api('/live', 'PUT', { ...data.live.run, ...next }); return said; };
/** What needs the admin's eye, in plain words. Empty when all is well. */
function attention() {
  const d = data, out = [], add = (t, s, to, word, fine) => out.push(h('li', { class: fine ? 'fine' : null }, ic(fine ? 'eye' : 'warn'), h('div', {}, h('b', {}, t), h('small', {}, s)), h('a', { class: 'go', href: `#${to}` }, word)));
  if (d.live.run.paused) add('The live match is paused', 'Fans see no new balls until you start it.', 'live', 'Open');
  if (!d.backup) add('Accounts are not backed up', 'A restart of the server can wipe them. Add the Redis address in Render.', 'system', 'See');
  if (!d.ai.some((x) => x.ready)) add('The AI is not answering', d.ai.length ? 'Its free limit is used up for now. Built-in texts are used.' : 'No AI key is set. Built-in texts are used.', 'system', 'See');
  if (d.faults) add(`${many(d.faults, 'fault')} in the error list`, 'Something in the app or on the server failed. Nobody\u2019s details are in the list.', 'errors', 'See');
  if (d.wrongTries >= 5) add(`${num(d.wrongTries)} wrong admin sign-ins today`, 'If that was not you, choose a new admin password in Render.', 'security', 'See');
  if (d.content.hidden.length) add(`${many(d.content.hidden.length, 'part')} of the app ${d.content.hidden.length === 1 ? 'is' : 'are'} hidden`, 'Fans cannot open them.', 'parts', 'Open', true);
  if (d.content.notice) add('A notice is up', d.content.notice.text, 'notice', 'Open', true);
  return out;
}
let finding = '';
/** Every section with what it is for, under its area. Typing narrows it, and finds single jobs too. */
function directory() {
  const box = h('div', { class: 'dir' }), input = h('input', { type: 'search', placeholder: 'Find a setting, like pause or colours', 'aria-label': 'Find a setting', maxlength: 40, autocomplete: 'off', oninput: () => { finding = input.value; draw(); } }); input.value = finding;
  const draw = () => {
    const q = finding.trim().toLowerCase(), hit = (...w) => q.split(/\s+/).every((x) => w.join(' ').toLowerCase().includes(x));
    if (!q) return box.replaceChildren(...AREAS.slice(1).map(([name, , , p]) => h('section', {}, h('h3', {}, name), menu(p))));
    const jobs = JOBS.filter(([t, , , w]) => hit(t, w)), found = PAGES.filter(([k, t, , , , sub]) => k !== 'home' && sub && hit(k, t, sub));
    box.replaceChildren(jobs.length || found.length ? h('ul', { class: 'menu' }, jobs.map(([t, k, open]) => entry(k, t, `In ${titleOf(k)}`, 'go', open)), found.map(([k, t, , , icon, sub]) => entry(k, t, sub, icon))) : h('p', { class: 'empty' }, 'Nothing found. Try another word, like match, news, chat or colour.'));
  };
  draw(); return h('section', { class: 'card' }, h('h3', {}, 'Where is everything?'), input, box);
}
const entry = (k, t, sub, icon, open) => h('li', {}, h('a', { href: `#${k}`, onclick: () => { after = open ?? null; } }, ic(icon), h('span', {}, h('b', {}, t), h('small', {}, sub))));
const menu = (p) => h('ul', { class: 'menu' }, p.map(([k, t, , , icon, sub]) => entry(k, t, sub, icon)));
/** What a phone shows when an area is tapped: its sections, each with what it is for. */
const landing = (name, p) => [head(name), card(null, menu(p))];
const scoreCard = (...more) => { const l = data.live, off = l.run.paused; return card(null, h('div', { class: off ? 'live off' : 'live' }, h('h3', {}, off ? 'Paused' : 'Live now'), h('small', {}, `${l.competition}, match ${l.matchNo}`)), h('div', { class: 'sides' }, l.teams.map((t) => h('div', {}, h('img', { src: t.logo, alt: '', width: 48, height: 48 }), h('b', {}, t.name)))), h('p', { class: 'score' }, l.score), more); };
function home() {
  const d = data, c = d.counts, look = attention(), tile = ([n, t]) => h('div', {}, h('b', {}, num(n)), h('span', {}, t));
  return [head('Home', 'What is happening now, and the way to everything you can change.'),
    h('div', { class: 'duo' }, scoreCard(h('a', { class: 'btn wide', href: '#live' }, 'Control the live match')),
      card('Needs your attention', look.length ? h('ul', { class: 'list look' }, look) : h('p', { class: 'empty yes' }, 'Everything is fine.'))),
    card(null, h('div', { class: 'tiles' }, [[d.fansOnline, 'Watching now'], [c.members, 'Members'], [c.joinedToday, 'Joined today'], [c.joinedWeek, 'Joined this week'], [c.predictions, 'Predictions'], [c.tickets, 'Ticket bookings']].map(tile))),
    directory()];
}

function live() {
  const run = data.live.run, flip = now(run.paused ? 'Start the match' : 'Pause the match', setRun({ paused: !run.paused }, run.paused ? 'The match goes on' : 'The match is paused')); flip.classList.add('run'); if (run.paused) flip.classList.add('main'); flip.prepend(ic(run.paused ? 'play' : 'pause'));
  return [head('Live match', 'The match every fan is watching right now.'), scoreCard(),
    card('Pause or start', h('p', { class: 'lead' }, run.paused ? 'The match is standing still. Fans see that it is paused.' : 'Balls come by themselves. Pausing stops them for every fan.'), flip),
    card('Speed', h('p', { class: 'lead' }, 'How fast the balls come: slow is one every 2.9 seconds, normal 2.5, fast 1.'), h('div', { style: 'margin-top:12px' }, seg('Speed', [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']], run.speed, (v) => setRun({ speed: v }, `Speed: ${v}`)().then((t) => { toast(t); return show(); }).catch(oops)))),
    card('Bowl by hand', h('p', { class: 'lead' }, 'Plays extra balls at once. Useful to reach the end of an over or an innings. It cannot be undone.'), h('div', { class: 'row3' }, [1, 6, 30].map((n) => now(n === 1 ? '1 ball' : `${n} balls`, async () => `${many((await api('/bowl', 'POST', { balls: n })).bowled, 'ball')} bowled`))))];
}

function matches() {
  return [head('Coming matches', 'The next 20 matches, in the order they are played. The live one cannot be changed.', ['Add match', () => addMatch()]), card(null, list(data.upcoming.map((m) => li(null, pair(m), [`Match ${m.matchNo}, ${m.competition}`, m.venue, m.added ? mine('Added by you') : null, m.booked ? `${many(m.booked, 'seat')} booked` : null],
    h('div', { class: 'acts' }, edit(title(m), () => addMatch(m)), sure('Remove', title(m), m.booked ? `The ${many(m.booked, 'booked seat')} will be cancelled, and the later matches move up by one.` : 'The later matches move up by one.', async () => { const r = await api(`/matches/${m.matchNo}`, 'DELETE'); return r.cancelled ? `Match removed, ${many(r.cancelled, 'booking')} cancelled` : 'Match removed'; }))))))];
}
/** One form for a new match and for changing a coming one. */
function addMatch(m) {
  const all = [...groups(), ...(m ? [] : SERIES.filter((s) => s.custom).map((s) => ({ name: s.name, teams: s.teams, series: s.slug })))], sel = () => h('select'), slugs = m?.teams.map((t) => TEAMS.find((x) => x.name === t.name)?.slug);
  const comp = sel(), home = sel(), away = sel(), venue = sel(), at = sel(), g = () => all[comp.value], was = m ? Math.max(0, all.findIndex((x) => slugs.every((s) => x.teams.some((t) => t.slug === s)))) : 0;
  const fillAway = (v = away.value) => away.replaceChildren(...options(g().teams.filter((t) => t.slug !== home.value).map((t) => [t.slug, t.name]), v)), fill = (a, b) => { home.replaceChildren(...options(g().teams.map((t) => [t.slug, t.name]), a)); fillAway(b); };
  comp.append(...options(all.map((x, i) => [i, x.name]), was)); venue.append(...options(VENUES.map((v) => [v.name, `${v.name}, ${v.city}`]), m?.venue.split(', ')[0])); at.append(...options(data.upcoming.map((x, i) => [x.matchNo, i ? `After ${title(data.upcoming[i - 1])}` : 'Next, after the live match'])));
  comp.onchange = () => fill(); home.onchange = () => fillAway(); fill(slugs?.[0], slugs?.[1]);
  ask(m ? `Change match ${m.matchNo}` : 'Add a match', [field('Competition', comp), h('div', { class: 'two' }, field('Team', home), field('Against', away)), field('Ground', venue), m ? (m.booked ? h('p', { class: 'note' }, `${many(m.booked, 'booked seat')} for the old match will be cancelled.`) : null) : field('When', at)], m ? 'Save match' : 'Add match', async () => {
    const b = { home: home.value, away: away.value, venue: venue.value }; if (m) return `Saved: ${title((await api(`/matches/${m.matchNo}`, 'PUT', b)).match)}`;
    return `Added: ${title((await api('/matches', 'POST', { ...b, at: Number(at.value), ...(g().series ? { series: g().series } : {}) })).match)}`;
  });
}

async function series() {
  const { series: all } = await api('/series'), row = (s) => li(null, s.name, [`${many(s.teams, 'team')}, ${day(s.start)} to ${day(s.end)}`, s.yours ? mine('Added by you') : null, s.off ? 'Taken off the app' : null],
    s.off ? now('Put back', async () => { await api(`/series/${s.slug}/back`, 'POST'); return `${s.name} is back`; }) : sure('Remove', s.name, 'It leaves the app, and its coming matches are removed with their bookings. You can put it back later.', async () => { const r = await api(`/series/${s.slug}`, 'DELETE'); return r.cancelled ? `Series removed, ${many(r.cancelled, 'booking')} cancelled` : 'Series removed'; }), s.off ? 'dim' : null);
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

let squad = 'india', seek = '';
/** The form for a player: a new one for the team that is open, or one to change. */
function openPlayer(p, t = TEAMS.find((x) => x.slug === squad)) {
  const url = `/squads/${t.slug}/players`, fixed = p && t.players.includes(p.name), name = h('input', { maxlength: 30, autocomplete: 'off', value: p?.name ?? '' }), role = h('select', {}, options(PLAYER_ROLES.map((x) => [x, x]), p?.role)), to = h('select', {}, teamGroups());
  ask(p ? `Change ${p.name}` : 'Add a player', [p ? null : field('Team', to), field('Name', name), fixed ? h('p', { class: 'note' }, 'The new name also replaces the old one in past scorecards.') : field('Plays as', role)], p ? 'Save' : 'Add player',
    async () => { if (!p) squad = to.value; await api(p ? `${url}/${encodeURIComponent(p.name)}` : `/squads/${to.value}/players`, p ? 'PUT' : 'POST', { name: name.value, role: role.value }); seek = ''; return p ? 'Player saved' : `${name.value.trim()} added to ${TEAMS.find((x) => x.slug === squad).name}`; });
}
const teamGroups = () => groups().map((g) => h('optgroup', { label: g.name }, options(g.teams.map((x) => [x.slug, x.name]), squad)));
function players() {
  const t = TEAMS.find((x) => x.slug === squad), all = squadOf(t), box = h('div');
  const row = (p, of, named) => li(null, p.name, [named ? `${p.role}, ${of.name}` : p.role, of.players.includes(p.name) ? null : mine('Added by you')], h('div', { class: 'acts' }, edit(p.name, () => openPlayer(p, of)), sure('Remove', p.name, `${p.name} leaves ${of.name}. A team always keeps at least 11 players.`, async () => { const { instead } = await api(`/squads/${of.slug}/players/${encodeURIComponent(p.name)}`, 'DELETE'); return instead ? `${p.name} removed. ${instead} takes the place` : `${p.name} removed`; })));
  const draw = () => { const q = seek.trim().toLowerCase(), found = q ? TEAMS.flatMap((x) => squadOf(x).filter((p) => p.name.toLowerCase().includes(q)).map((p) => [p, x])).slice(0, 30) : null; box.replaceChildren(found ? card('Found in every team', list(found.map(([p, x]) => row(p, x, true)), 'No player by that name.')) : card(`${t.name}, ${many(all.length, 'player')}`, list(all.map((p) => row(p, t))))); };
  const find = h('input', { type: 'search', placeholder: 'Find a player in any team', 'aria-label': 'Find a player in any team', maxlength: 30, value: seek, oninput: () => { seek = find.value; draw(); } }); draw();
  return [head('Players', 'Everyone who plays for the team.', ['Add player', () => openPlayer()]), h('div', { class: 'pick' }, h('select', { 'aria-label': 'Team', onchange: (e) => { squad = e.target.value; seek = ''; show(false).catch(trouble); } }, teamGroups()), find), box];
}

let rk = { side: 'men', kind: 'teams', format: 't20i' };
async function rankings() {
  const { side, kind } = rk, women = side === 'women', format = women && rk.format === 'test' ? 'odi' : rk.format, at = `/rankings/${side}/${kind}?format=${format}`, { list: rows } = await api(at), set = (name, rating) => api(at, 'PUT', { name, rating });
  const names = kind === 'teams' ? rows.map((x) => [x.name, x.name]) : [...COUNTRIES].filter((t) => t.women === women).flatMap((t) => squadOf(t).map(({ name: n }) => [n, `${n}, ${t.name}`])).sort((a, b) => a[1].localeCompare(b[1]));
  const change = (row) => { const who = h('select', { disabled: !!row }, options(names, row?.name)), pts = h('input', { type: 'number', min: 1, max: 1000, step: 1, inputmode: 'numeric', value: row?.rating ?? '' }); ask(row ? `Points for ${row.name}` : 'Set points', [row ? null : field(kind === 'teams' ? 'Team' : 'Player', who), field('Points, 1 to 1000', pts)], 'Save', async () => { await set(row?.name ?? who.value, pts.value === '' ? 0 : Number(pts.value)); return 'Ranking updated'; }); };
  return [head('Rankings', 'The figures are made up for the demo. Set the points yourself to move a team or player.', ['Set points', () => change(), 'pencil']), h('div', { class: 'pick' }, seg('Men or women', [['men', 'Men'], ['women', 'Women']], side, (v) => { rk.side = v; show(false).catch(trouble); }), h('select', { 'aria-label': 'Format', onchange: (e) => { rk.format = e.target.value; show(false).catch(trouble); } }, options([['odi', 'ODI'], ['t20i', 'T20I'], ...(women ? [] : [['test', 'Test']])], format)), h('select', { 'aria-label': 'Ranking', onchange: (e) => { rk.kind = e.target.value; show(false).catch(trouble); } }, options([['teams', 'Teams'], ['batting', 'Batting'], ['bowling', 'Bowling'], ['allRounders', 'All-rounders']], kind))),
    card(null, list(rows.map((x) => li(h('span', { class: 'num' }, x.rank), x.name, [x.team ?? `${num(x.matches)} matches, ${num(x.points)} points`, x.set ? mine('Set by you') : null], [h('span', { class: 'pts' }, num(x.rating)), h('div', { class: 'acts' }, edit(x.name, () => change(x)), x.set ? now('Undo', async () => { await set(x.name, null); return 'Back to the worked-out points'; }) : null)])), 'Nobody is ranked here yet.'))];
}

const writeStory = (p) => { const t = h('input', { maxlength: 120, value: p?.title ?? '' }), s = h('textarea', { maxlength: 1200 }, p?.summary ?? ''); ask(p ? 'Change story' : 'Write a story', [field('Headline', t), field('Story', s)], p ? 'Save' : 'Publish', async () => { await api(p ? `/news/${p.id}` : '/news', p ? 'PUT' : 'POST', { title: t.value, summary: s.value }); return p ? 'Story saved' : 'Story published'; }); };
async function news() {
  const d = await api('/news');
  return [head('News', 'Your stories come first on the News page. The automatic ones are written from the matches.', ['Write story', () => writeStory(), 'pencil']),
    card('Your stories', list(d.posts.map((p) => li(null, p.title, [p.summary.length > 140 ? `${p.summary.slice(0, 140)}…` : p.summary, here(p.ts)], h('div', { class: 'acts' }, edit(p.title, () => writeStory(p)), sure('Remove', `“${p.title}”`, 'The story disappears for everyone. This cannot be undone.', async () => { await api(`/news/${p.id}`, 'DELETE'); return 'Story removed'; })))), 'You have not written any yet.')),
    card('Automatic stories', list(d.auto.map((a) => li(null, a.title, [a.tag, a.hidden ? 'Hidden from fans' : null], sw(`Show ${a.title}`, !a.hidden, async (on) => { await api(`/news/${a.id}/hide`, 'PUT', { hidden: !on }); return on ? 'Story shown' : 'Story hidden'; }), a.hidden ? 'dim' : null))))];
}

const KINDS = [['recap', 'Written recap'], ['en', 'Spoken summary, English'], ['hi', 'Spoken summary, Hindi'], ['kn', 'Spoken summary, Kannada'], ['te', 'Spoken summary, Telugu'], ['ta', 'Spoken summary, Tamil']], BY = { you: 'Written by you', ai: 'Written by AI', 'built-in': 'Written from the scorecard' };
async function reports() {
  const { reports: rows, voice, votes } = await api('/reports'), any = Object.values(votes).some((v) => v.up || v.down);
  return [head('Match reports', 'The recap fans read and the summary they hear after a match. Correct the words, or have them written again.'), card('What fans think of the spoken summary', any ? h('dl', {}, KINDS.slice(1).map(([k, t]) => h('div', {}, h('dt', {}, t.split(', ')[1]), h('dd', {}, votes[k].up || votes[k].down ? `${num(votes[k].up)} liked, ${num(votes[k].down)} did not` : 'No votes yet')))) : h('p', { class: 'empty' }, 'No votes yet. Fans can like or dislike a summary after they listen.')),
    card(null, list(rows.map((r) => li(null, pair(r), [r.result, r.by === 'you' ? mine(BY.you) : BY[r.by]], btn('Open', () => openReport(r, voice), title(r)))), 'The first report comes when a match ends.'))];
}
/** Plays the words fans hear now. The clip is only made when Listen is pressed, because each one costs a little. */
function listenTo(r, lang) {
  const note = h('p', { class: 'note', 'aria-live': 'polite' }, 'You hear the saved words, the same as fans.'), box = h('div', { class: 'hear' }); let au = null;
  const stop = () => { if (au) { au.pause(); au.remove(); au = null; } go.hidden = false; go.disabled = false; go.lastChild.textContent = 'Listen'; };
  const go = btn('Listen', () => {
    stop(); go.disabled = true; go.lastChild.textContent = 'Preparing\u2026'; const mine = au = h('audio', { controls: true, 'aria-label': 'Spoken summary', src: `/api/matches/demo/events/${r.matchNo}/summary/audio?lang=${lang()}&v=${Date.now()}` });
    mine.onplaying = () => { if (mine !== au) return; go.hidden = true; if (!mine.isConnected) box.append(mine); };
    mine.play().catch(() => { if (mine !== au) return; stop(); note.textContent = 'The voice is not available right now. Try again in a minute.'; });
  });
  go.prepend(ic('play')); box.append(go, note); $('#dlg').addEventListener('close', stop, { once: true }); return { box, stop };
}
async function openReport(r, voice) {
  const kind = h('select', {}, options(KINDS)), text = h('textarea', { maxlength: 3000, style: 'min-height:260px' }), by = h('p', { class: 'note', 'aria-live': 'polite' }); let want = 0;
  const fill = async (get) => { const me = ++want; by.textContent = 'Loading…'; text.disabled = again.disabled = true; try { const d = await get(`/reports/${r.matchNo}/${kind.value}`); if (me !== want) return; text.value = d.text; by.textContent = BY[d.by]; } catch (x) { if (me === want) by.textContent = x.message; } text.disabled = again.disabled = false; };
  const again = btn('Write it again', () => { hear?.stop(); return fill((p) => api(`${p}/again`, 'POST')); }); const hear = voice ? listenTo(r, () => kind.value) : null, showHear = () => { if (hear) { hear.stop(); hear.box.hidden = kind.value === 'recap'; } }; kind.onchange = () => { showHear(); fill((p) => api(p)); }; showHear();
  ask(title(r), [field('Report', kind), field('Text', text), by, again, hear?.box], 'Save my text', async () => { await api(`/reports/${r.matchNo}/${kind.value}`, 'PUT', { text: text.value }); return 'Report saved'; }); fill((p) => api(p));
}

async function predictions() {
  const d = await api('/predictions'), all = (c) => Object.values(c).reduce((a, b) => a + b, 0), o = d.open, n = o ? all(o.counts) : 0;
  return [head('Predictions', 'What fans think the next over will bring. Totals only, never who picked what.'),
    card(o ? `Next to predict: ${o.team}, over ${o.over + 1}` : 'Next over', o ? [h('div', { class: 'bars' }, BUCKETS.map((k) => h('div', {}, h('span', {}, `${k} runs`), h('u', {}, h('i', { style: `width:${n ? (100 * o.counts[k]) / n : 0}%` })), h('b', {}, o.counts[k])))), h('p', { class: 'note' }, n ? `${many(n, 'prediction')} so far` : 'No predictions for this over yet')] : h('p', { class: 'empty' }, 'The next innings opens for predictions soon.')),
    card('Finished overs', list(d.recent.map((x) => li(null, `${x.team}, over ${x.over + 1}`, [`Match ${x.matchNo}, ${x.runs} runs`], h('span', { class: 'pts' }, `${x.counts[x.actual]} of ${all(x.counts)} right`))), 'No finished predictions yet.')),
    card('Leaderboard', list(d.top.map((x, i) => li(h('span', { class: 'num' }, i + 1), x.name, [many(x.predictions, 'prediction')], h('span', { class: 'pts' }, many(x.points, 'point')))), 'Nobody has predicted yet.'))];
}
const chat = () => [head('Fan chat', 'The newest 30 messages. You can remove a message, or stop the fan who wrote it from chatting.'), card(null, list(data.chat.map((m) => li(null, m.name, [h('small', { 'data-id': m.id }, m.text), ago(m.ts)], h('div', { class: 'acts' },
  h('button', { class: 'btn ib', type: 'button', title: 'Stop from chatting', 'aria-label': `Stop ${m.name} from chatting`, onclick: () => ask(`Stop ${m.name} from chatting?`, h('p', { class: 'lead' }, 'They can still use the rest of the app. You can let them chat again under Members.'), 'Stop chatting', async () => { await api(`/chat/${m.id}/mute`, 'POST'); return `${m.name} can no longer chat`; }) }, ic('mute')),
  sure('Remove', `the message from ${m.name}`, 'It disappears for everyone. This cannot be undone.', async () => { await api(`/chat/${m.id}`, 'DELETE'); return 'Message removed'; })))), 'No messages yet.'))];

async function tickets() {
  const d = await api('/tickets'), open = !data.content.hidden.includes('tickets'), rs = (n) => `$${num(n)}`;
  return [head('Tickets', 'Demo bookings for the live match and the coming ones. Totals only, never who booked. No money is taken.'),
    card(null, h('div', { class: 'tiles two-up' }, [[d.seats, 'Seats booked'], [d.bookings, 'Bookings']].map(([n, t]) => h('div', {}, h('b', {}, num(n)), h('span', {}, t))))),
    card('Ticket booking', h('ul', { class: 'list' }, li(null, open ? 'Fans can book' : 'Booking is closed', ['Seats already booked stay valid.'], sw('Ticket booking', open, async (on) => { await api('/sections/tickets', 'PUT', { on }); return on ? 'Booking is open' : 'Booking is closed'; })))),
    card('Booked matches', list(d.matches.map((m) => li(null, pair(m), [m.live ? 'Being played now' : `Match ${m.matchNo}, ${m.competition}`, `${many(m.seats, 'seat')} in ${many(m.bookings, 'booking')}, ${rs(m.total)}`], sure('Cancel', `the bookings for ${title(m)}`, `${many(m.seats, 'seat')} will be cancelled for the fans who booked them. This cannot be undone.`, async () => `${many((await api(`/tickets/${m.matchNo}`, 'DELETE')).cancelled, 'booking')} cancelled`, 'Cancel bookings'))), 'Nobody has booked a seat for a coming match.'))];
}

async function members() {
  let got = (await api('/members')).members, q = '', typing = 0; const box = h('div'), more = btn('Show more', () => find(true).catch(oops)), input = h('input', { type: 'search', placeholder: 'Find by name or user ID', 'aria-label': 'Find a member by name', maxlength: 50, oninput: () => { clearTimeout(typing); typing = setTimeout(() => find().catch(oops), 250); } });
  const draw = (last) => { more.hidden = last < 30; box.replaceChildren(list(got.map((m) => li(null, m.name, [`User ID: ${m.username}`, m.role === 'admin' ? 'Admin' : `Joined ${here(m.createdAt)}`, m.muted ? h('small', { class: 'warned' }, 'Cannot chat') : null, m.early ? mine('Sees new features first') : null], m.role === 'admin' ? null : h('div', { class: 'acts' }, btn(m.early ? 'Not first' : 'New first', async (e) => { const b = e.currentTarget; b.disabled = true; try { m.early = (await api(`/members/${m.id}/early`, 'PUT', { on: !m.early })).early; toast(m.early ? `${m.name} sees new features first` : `${m.name} sees them with everyone else`); draw(last); } catch (x) { oops(x); b.disabled = false; } }, m.name), btn(m.muted ? 'Let chat' : 'Stop chat', async (e) => { const b = e.currentTarget; b.disabled = true; try { await api(`/members/${m.id}/chat`, 'PUT', { on: m.muted }); m.muted = !m.muted; toast(m.muted ? `${m.name} can no longer chat` : `${m.name} can chat again`); draw(last); } catch (x) { oops(x); b.disabled = false; } }, m.name), sure('Remove', m.name, 'The account and everything in it is deleted: predictions, chat, tickets and photo. This cannot be undone.', async () => { await api(`/members/${m.id}`, 'DELETE'); return `${m.name} removed`; }, 'Delete account')))), 'Nobody by that name or user ID.')); };
  async function find(next = false) { q = input.value.trim(); const mineQ = q, d = await api(`/members?q=${encodeURIComponent(q)}${next && got.length ? `&before=${got.at(-1).id}` : ''}`); if (mineQ !== q) return; got = next ? [...got, ...d.members] : d.members; draw(d.members.length); }
  draw(got.length); return [head('Members', 'Everyone with an account. Emails, phone numbers and photos are private, so they are never shown here.'), input, card(null, box), more];
}

async function problems() {
  const { problems: all } = await api('/problems');
  return [head('Problem reports', 'What fans wrote in Report a Problem, newest first. Remove one when it is sorted out.'), card(null, list(all.map((p) => li(null, p.name ?? 'Visitor, not signed in', [p.text, [p.page ? `Page: ${p.page}` : null, here(p.ts)].filter(Boolean).join(', ')], h('div', { class: 'acts' }, sure('Remove', 'this report', 'It disappears from this list. This cannot be undone.', async () => { await api(`/problems/${p.id}`, 'DELETE'); return 'Report removed'; })))), 'Nobody has reported a problem.'))];
}

const PARTS = [['news', 'News', 'The News page'], ['play', 'Predictions and leaderboard', 'The Play page and the Predict button'], ['chat', 'Fan chat', 'Chat in the live match'], ['ask', 'Ask AI', 'Questions about the match'], ['tickets', 'Ticket booking', 'Tickets already booked stay in Account'], ['rankings', 'Rankings', 'The rankings pages'], ['tests', 'Test matches', 'Tests on the Matches and Series pages'], ['real', 'Real match', 'The World Cup final played back ball by ball'], ['recap', 'AI match recap', 'The written recap of a finished match'], ['voice', 'AI match summary', 'The spoken summary in five languages']];
const FEATURES = [['mic', 'Voice questions', 'The microphone in Ask AI'], ['lang', 'Menu languages', 'Hindi, Telugu, Tamil and Kannada menus'], ['dark', 'Dark theme', 'The dark look in App Theme'], ['twofa', 'Two-factor sign-in', 'Setting it up. Fans who have it keep it']], SHARES = [[100, 'Everyone'], [50, 'Half of the fans'], [20, '1 in 5 fans'], [5, '1 in 20 fans']];
const parts = () => {
  const row = ([k, name, sub]) => {
    const on = !data.content.hidden.includes(k), share = data.content.part?.[k] ?? 100, who = h('select', { 'aria-label': `Who sees ${name}`, onchange: async () => { who.disabled = true; try { await api(`/sections/${k}`, 'PUT', { on: true, percent: Number(who.value) }); toast(`${name}: ${who.selectedOptions[0].textContent.toLowerCase()}`); await show(); } catch (x) { oops(x); who.disabled = false; } } }, options(SHARES.some(([v]) => v === share) ? SHARES : [...SHARES, [share, `${share}% of the fans`]], share));
    return li(null, name, [sub, on ? who : null], sw(name, on, async (next) => { await api(`/sections/${k}`, 'PUT', { on: next }); return `${name} ${next ? 'shown' : 'hidden'}`; }), 'part');
  };
  return [head('Show and hide', 'Switch something off and it disappears for fans at once. Nothing is deleted. To try something out, show it to a part of the fans first.'), card('Parts of the app', h('ul', { class: 'list' }, PARTS.map(row))), card('Features', h('ul', { class: 'list' }, FEATURES.filter(([k]) => k !== 'twofa' || data.twoFactorOpen).map(row))),
    h('p', { class: 'note' }, 'Fans marked \u201cNew first\u201d under Members see everything that is on, whatever the share. Each phone works out for itself whether it is in the share, so nobody is followed.')];
};
/** What failed, in the app on a phone or on the server. */
async function errors() {
  const { errors: all } = await api('/errors'), when = (e) => `${e.count === 1 ? 'Once' : `${num(e.count)} times`}, last ${ago(e.last)}`;
  return [head('Error list', 'Faults in the app or on the server, newest first. The same fault is one line. No names, emails, phone numbers or addresses are kept with it.'),
    card(null, list(all.map((e) => li(null, e.message, [`${e.where === 'app' ? 'In the app' : 'On the server'}${e.page ? `, ${e.page}` : ''}`, when(e), e.stack ? h('details', { class: 'trace' }, h('summary', {}, 'Where in the code'), h('pre', {}, e.stack)) : null], h('div', { class: 'acts' }, sure('Remove', 'this fault', 'It disappears from this list, and comes back if it happens again.', async () => { await api(`/errors/${e.id}`, 'DELETE'); return 'Removed'; })))), 'Nothing has failed.')),
    all.length > 1 ? sureAll() : null];
}
const sureAll = () => btn('Clear the list', () => ask('Clear the error list?', h('p', { class: 'lead' }, 'All lines disappear. A fault that still happens comes back.'), 'Clear the list', async () => { await api('/errors', 'DELETE'); return 'The error list is empty'; }));

/* ---- how the app looks and what it says ---- */
const COLORS = [['#d3122e', 'Red'], ['#c2410c', 'Orange'], ['#0b6b38', 'Green'], ['#0f6b74', 'Teal'], ['#1d4ed8', 'Blue'], ['#1e3a6e', 'Navy'], ['#6d28d9', 'Purple'], ['#b0186b', 'Pink']], PAGE_NAMES = [['cool', 'Cool grey'], ['plain', 'White'], ['warm', 'Warm']];
let draft = null; // the colours being tried, until they are saved
function theme() {
  const saved = data.content.theme ?? { color: LOOK.color, page: LOOK.page }; draft ??= { ...saved }; const see = h('div', { class: 'see', role: 'img', 'aria-label': 'What the app will look like' }), sws = h('div', { class: 'sws', role: 'group', 'aria-label': 'Main colour' }), bg = h('div'), said = h('p', { class: 'note', 'aria-live': 'polite' }), own = h('input', { type: 'color', id: 'ownColor', value: draft.color });
  const save = btn('Use these colours', async () => { save.disabled = true; try { await api('/theme', 'PUT', draft); draft = null; toast('Saved. Every open app changes now'); await show(); } catch (x) { oops(x); save.disabled = false; } }), usual = btn('Back to the usual', async () => { usual.disabled = true; try { await api('/theme', 'DELETE'); draft = null; toast('The usual colours are back'); await show(); } catch (x) { oops(x); usual.disabled = false; } }); save.classList.add('main');
  const paint = () => {
    const c = shades(draft.color); see.setAttribute('style', `--c:${c.main};--t:${c.tint};--d:${c.deep};--p:${LOOK.pages[draft.page]}`);
    see.replaceChildren(h('div', { class: 't' }, h('img', { src: '/logo-word.webp', alt: '' })), h('div', { class: 'c' }, h('span', {}, 'India', h('b', {}, '86/2')), h('span', {}, 'Australia', h('b', {}, '84/6')), h('p', {}, 'India won by 8 wickets')), h('div', { class: 'g' }, h('b', {}, 'Predict'), h('em', {}, 'Coming up')), h('div', { class: 'n' }, h('b', {}, 'Matches'), h('span', {}, 'News'), h('span', {}, 'Play'), h('span', {}, 'Account')));
    sws.replaceChildren(...COLORS.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === draft.color), onclick: () => { draft.color = v; own.value = v; said.textContent = ''; paint(); } }, h('i', { style: `background:${v}` }), t)));
    bg.replaceChildren(seg('Background', PAGE_NAMES, draft.page, (v) => { draft.page = v; paint(); })); save.disabled = draft.color === saved.color && draft.page === saved.page; usual.hidden = !data.content.theme;
  };
  own.oninput = () => { draft.color = readable(own.value); said.textContent = draft.color === own.value ? '' : 'Made a little darker, so white words on it stay easy to read.'; paint(); }; paint();
  return [head('Colours', 'The colour of the whole app. Wickets and errors stay red.'), h('div', { class: 'looks' }, h('div', { class: 'stack' }, card('Main colour', sws, h('div', { class: 'own' }, h('label', { for: 'ownColor' }, 'Your own colour'), own), said), card('Background', bg)), h('div', { class: 'look-see' }, card('Preview', see, h('div', { class: 'acts2' }, save, usual))))];
}
function form(titleText, fields, label, run, extra) {
  const why = h('p', { class: 'bad', role: 'alert', hidden: true }), go = h('button', { class: 'btn main', type: 'submit' }, label);
  return h('form', { class: 'card', novalidate: true, onsubmit: async (e) => { e.preventDefault(); go.disabled = true; why.hidden = true; try { toast(await run()); await show(); } catch (x) { if (!x.out && !pin(e.target, x.message)) { why.textContent = x.message; why.hidden = false; } } go.disabled = false; } }, h('h3', {}, titleText), fields, why, h('div', { class: 'acts2' }, go, extra));
}
let kind = 'info';
function notice() {
  const n = data.content.notice, text = h('textarea', { maxlength: 160, style: 'min-height:88px' }, n?.text ?? ''), hours = h('select', {}, options([[24, 'For a day'], [1, 'For an hour'], [72, 'For three days'], [168, 'For a week'], [0, 'Until I take it down']])), kinds = h('div');
  const drawKind = () => kinds.replaceChildren(seg('Kind of notice', [['info', 'Normal'], ['important', 'Important']], kind, (v) => { kind = v; drawKind(); })); drawKind();
  return [head('Notice', 'A short message at the top of the Matches page, for every fan.'),
    form(n ? 'The notice that is up' : 'Put up a notice', [h('p', { class: 'lead' }, n ? `Shown at the top of the Matches page${n.until ? ` until ${new Date(n.until).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : ' until you take it down'}.` : 'It is shown at the top of the Matches page. Fans can close it.'), field('Words', text), h('label', {}, 'Kind'), kinds, field('How long', hours)], n ? 'Save the notice' : 'Put it up', async () => { await api('/notice', 'PUT', { text: text.value, kind, hours: Number(hours.value) }); return 'The notice is up'; }, n ? now('Take it down', async () => { await api('/notice', 'DELETE'); return 'The notice is down'; }) : null)];
}
function welcome() {
  const w = data.content.welcome, t = h('input', { maxlength: 70, value: w?.title ?? 'Live cricket, with an AI that knows the match' }), s = h('textarea', { maxlength: 140, style: 'min-height:88px' }, w?.sub ?? 'Follow every ball, ask the match anything and predict the next over.');
  return [head('Welcome screen', 'The first words a new fan reads.'), form('The words', [field('Headline', t), field('Line under it', s)], 'Save', async () => { await api('/welcome', 'PUT', { title: t.value, sub: s.value }); return 'Welcome screen saved'; }, w ? now('Back to the usual', async () => { await api('/welcome', 'DELETE'); return 'The usual words are back'; }) : null)];
}
const AI_SAYS = { working: ['Working', 'yes'], unused: ['Ready, not used yet', 'yes'], limit: ['Free limit for the day used up', 'no'], busy: ['Asked too fast, back in a minute', 'no'], key: ['Key not accepted', 'no'], trouble: ['Did not answer', 'no'] };
let aiOpen = false;
/** The AI models line. It opens to show every model and what is wrong with it. */
function aiList(ai) {
  const ready = ai.filter((x) => x.ready).length, has = (s) => ai.some((x) => x.state === s), tips = [
    has('limit') && 'A free limit comes back by itself within a day. To stop running out, turn on billing for that key at aistudio.google.com (Gemini) or console.groq.com (Groq).',
    has('key') && 'If a key is not accepted, make a new one and put it in Render, under Environment.',
    has('trouble') && 'A model that did not answer is tried again the next time it is needed.',
    ready < ai.length && (ai.some((x) => x.ready && x.job !== 'chat') ? 'The models that work take over from the others, so fans still get AI text.' : 'Until then, every ball gets a stand-in line, and Ask AI and the summaries use the app\u2019s own text.')].filter(Boolean);
  const box = h('details', { class: 'ai', ontoggle: () => { aiOpen = box.open; } }, h('summary', {}, h('span', {}, 'AI models'), h('b', { class: ready ? 'yes' : 'no' }, `${ready} of ${ai.length} ready`)),
    h('ul', { class: 'list' }, ai.map((x) => h('li', {}, h('div', {}, h('b', {}, x.model.split('/').pop()), h('small', {}, `${x.company}, ${x.job === 'chat' ? 'checks chat messages' : 'commentary, summaries and Ask AI'}`), h('small', { class: `st ${AI_SAYS[x.state][1]}` }, AI_SAYS[x.state][0] + (x.at && x.state !== 'unused' ? `, ${ago(x.at)}` : '')))))),
    tips.map((s) => h('p', { class: 'lead' }, s)), now('Check all models now', async () => { const { ai: seen } = await api('/ai/check', 'POST'); return `${seen.filter((x) => x.ready).length} of ${seen.length} ready`; }));
  box.open = aiOpen; return box;
}
const STATE = { ok: ['Working', true], off: ['Not in use', null], down: ['Not working', false] };
async function system() {
  const d = data, x = await api('/health'), c = x.checks, hr = Math.floor(d.uptimeSec / 3600), mi = Math.floor(d.uptimeSec / 60) % 60, row = ([k, v, ok]) => h('div', {}, h('dt', {}, k), h('dd', { class: ok == null ? null : ok ? 'yes' : 'no' }, v)), state = (k, name, more) => [name, `${STATE[c[k]][0]}${c[k] === 'ok' && more ? `, ${more}` : ''}`, STATE[c[k]][1]];
  const got = x.cache.hits + x.cache.shared, all = got + x.cache.misses;
  return [head('Health', 'Whether everything behind the app is working.'),
    card('Checks', h('dl', {}, [state('database', 'Database', `answers in ${x.databaseMs} ms`), d.live.run.paused ? ['Live match', 'Paused', false] : state('match', 'Live match', x.lastBallSec == null ? '' : `last ball ${x.lastBallSec} s ago`), c.backup === 'off' ? ['Backup (Redis)', d.backup ? 'On' : 'Not set up', !!d.backup] : state('backup', 'Backup (Redis)', x.backupAt ? `whole copy ${ago(x.backupAt)}` : ''), state('redis', 'Shared cache (Redis)'), state('ai', 'AI')].map(row))),
    card('The server', h('dl', {}, [['Running for', hr ? `${hr} h ${mi} min` : `${mi} min`], ['Memory in use', `${num(x.memoryMb)} MB of 512`, x.memoryMb < 440 ? null : false], ['Longest wait for a turn', `${x.delayMs} ms`, x.delayMs < 250 ? null : false], ['Answers from the cache', all ? `${Math.round((100 * got) / all)}% of ${num(all)}` : 'None asked yet'], ...(x.pool ? [['Extra database connections', x.pool.open ? `${x.pool.open} open` : 'Ready when needed']] : []), ['Alerts sent since the start', `${num(x.alerts.sent)} to ${num(x.alerts.browsers)} ${x.alerts.browsers === 1 ? 'browser' : 'browsers'}${x.alerts.failed ? `, ${num(x.alerts.failed)} refused` : ''}`], ...(x.copy ? [['Copy behind the load balancer', x.copy]] : []), ...(x.commit ? [['Version', x.commit]] : [])].map(row))),
    card('AI', d.ai.length ? aiList(d.ai) : null, h('dl', {}, [...(d.ai.length ? [] : [['AI models', 'No key set', false]]), ['Voice (Sarvam)', d.voice ? 'On' : 'No key set', !!d.voice]].map(row)))];
}
/** Two-factor sign-in for this panel: scan, type a code, keep the backup codes. */
function secondLock() {
  const pass = () => h('input', { type: 'password', autocomplete: 'current-password', maxlength: 128 }), code = () => h('input', { inputmode: 'text', autocomplete: 'one-time-code', maxlength: 11 });
  if (data.twoFactor) return card('Two-factor sign-in', h('p', { class: 'lead' }, 'On. This panel asks for a code from your authenticator app after the password. If you lose your phone and your backup codes, set a new ADMIN_PASSWORD in Render: that turns it off.'),
    btn('Turn it off', () => { const p = pass(), c = code(); ask('Turn two-factor sign-in off?', [h('p', { class: 'lead' }, 'After this the password alone opens the panel.'), field('Admin password', p), field('Code from the app, or a backup code', c)], 'Turn it off', async () => { await api('/2fa/disable', 'POST', { password: p.value, code: c.value }); return 'Two-factor sign-in is off'; }); }));
  if (!data.twoFactorOpen) return card('Two-factor sign-in', h('p', { class: 'lead' }, 'Coming soon. Nobody can set it up yet, neither fans nor the admin.'));
  return card('Two-factor sign-in', h('p', { class: 'lead' }, 'Off. When it is on, this panel asks for a code from an authenticator app on your phone after the password. Anyone you gave the admin password to will need that code as well, so turn it on only when nobody else has to sign in.'),
    btn('Set it up', () => { const p = pass(); ask('Set up two-factor sign-in', field('Admin password', p), 'Next', async () => { const s = await api('/2fa/start', 'POST', { password: p.value }); setTimeout(() => scan(s), 0); return 'Now scan the code'; }); }));
}
function scan(s) {
  const c = h('input', { inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6 }), pic = h('div', { class: 'qr', role: 'img', 'aria-label': 'QR code for your authenticator app' }); if (/^[Mhvz\d -]+$/.test(s.qr)) pic.innerHTML = `<svg viewBox="0 0 ${Number(s.size)} ${Number(s.size)}" shape-rendering="crispEdges"><path d="${s.qr}"/></svg>`;
  ask('Scan this with the app', [h('p', { class: 'lead' }, 'In Google Authenticator, Microsoft Authenticator or a similar app, add an account and point the camera here.'), pic, h('p', { class: 'note' }, 'Or type this key: ', h('b', { class: 'key' }, s.secret.match(/.{4}/g).join(' '))), field('The 6-digit code it shows', c)], 'Turn it on', async () => { const { codes } = await api('/2fa/enable', 'POST', { code: c.value }); setTimeout(() => keep(codes), 0); return 'Two-factor sign-in is on'; });
}
const keep = (codes) => ask('Keep these backup codes', [h('p', { class: 'lead' }, 'If you lose your phone, one of these lets you in. Each works once, and they are shown only now.'), h('ol', { class: 'spare' }, codes.map((c) => h('li', {}, c)))], 'I have saved them', async () => 'Backup codes saved');
function security() {
  return [head('Security', 'Who can get in, and everything that was done here.'),
    card('Who can open this panel', h('ul', { class: 'facts' }, ['Only the admin email with the admin password. No code, Google account or link opens it.', 'Five wrong tries from one place, or thirty from anywhere, and new places wait 15 minutes.', 'It asks for the password on every visit, and signs you out after 30 minutes without use.', 'To change the password, open Render, then Environment, and edit ADMIN_PASSWORD.'].map((t) => h('li', {}, t))), h('dl', {}, h('div', {}, h('dt', {}, 'Wrong tries today'), h('dd', {}, num(data.wrongTries))))),
    secondLock(),
    card('Sign out everywhere', h('p', { class: 'lead' }, 'Ends the admin session on every device, this one too.'), btn('Sign out on every device', () => $('#out').click())),
    card('What was done here', changes(30))];
}

/* ---- Home and four areas. Each section: address, name, what draws it, drawn again every 5 seconds or not, icon, what it is for ---- */
const AREAS = [['Home', 'home', 'home', [['home', 'Home', home, true, 'home', '']]],
  ['Cricket', 'matches', 'cricket', [
    ['live', 'Live match', live, true, 'play', 'Pause it, change the speed or bowl by hand'], ['matches', 'Coming matches', matches, true, 'matches', 'Add, change or remove the next 20 matches'],
    ['series', 'Series', series, false, 'trophy', 'Tournaments and tours, and when they are on'], ['players', 'Players', players, false, 'shirt', 'Every team and who plays for it'], ['rankings', 'Rankings', rankings, false, 'rank', 'Points of teams, batters and bowlers']]],
  ['Content', 'news', 'content', [
    ['news', 'News', news, false, 'news', 'Write stories, and hide automatic ones'], ['reports', 'Match reports', reports, false, 'doc', 'The written recap and spoken summary by AI'],
    ['notice', 'Notice', notice, false, 'bell', 'A message for every fan on the Matches page'], ['welcome', 'Welcome screen', welcome, false, 'hand', 'The first words a new fan reads']]],
  ['Fans', 'people', 'fans', [
    ['members', 'Members', members, false, 'people', 'Find a fan, stop them chatting, delete an account'], ['chat', 'Fan chat', chat, true, 'chat', 'Read the newest messages and remove bad ones'],
    ['predictions', 'Predictions', predictions, true, 'target', 'What fans expect, and the leaderboard'], ['tickets', 'Tickets', tickets, false, 'ticket', 'Seats booked for each match'], ['problems', 'Problem reports', problems, false, 'flag', 'What fans say is not working']]],
  ['App', 'gear', 'app', [
    ['theme', 'Colours', theme, false, 'drop', 'The main colour and background'], ['parts', 'Show and hide', parts, false, 'eye', 'Switch parts on or off, or try them on some fans'],
    ['system', 'Health', system, true, 'server', 'Server, backup and AI models'], ['errors', 'Error list', errors, false, 'bug', 'What failed in the app or on the server'], ['security', 'Security', security, true, 'lock', 'Who can get in, and what was changed']]]];
const LANDINGS = AREAS.slice(1).map(([name, , key, p]) => [key, name, () => landing(name, p)]);
const PAGES = [...AREAS.flatMap(([, , , p]) => p), ...LANDINGS], page = () => PAGES.find(([k]) => k === location.hash.slice(1)) ?? PAGES[0], areaOf = (k) => AREAS.find(([, , key, p]) => key === k || p.some((x) => x[0] === k)), titleOf = (k) => PAGES.find((x) => x[0] === k)[1];
let after = null; // a form to open once the section it belongs to is there
const link = (k, ...kids) => h('a', { href: `#${k}`, 'data-k': k, onclick: () => go(k) }, kids);
$('#nav').append(...AREAS.map(([name, icon, key, p]) => { const top = link(key, ic(icon), h('span', {}, name)); top.classList.add('top'); return h('div', { class: p.length > 1 ? 'area' : 'area alone' }, top, p.length > 1 ? h('div', { class: 'kids' }, p.map(([k, t, , , i]) => link(k, ic(i), h('span', {}, t)))) : null); }));
/** A tap on the section that is already open goes to its top and brings it up to date. */
function go(k) { if (page()[0] === k) { scrollTo(0, 0); show().catch(trouble); } }
function mark() {
  const at = page()[0], area = areaOf(at), back = $('#back'), inside = area[2] !== at; back.hidden = !inside; if (inside) { back.href = `#${area[2]}`; back.lastElementChild.textContent = area[0]; }
  for (const a of document.querySelectorAll('#nav a')) if (a.dataset.k === at) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  [...$('#nav').children].forEach((e, i) => e.classList.toggle('in', AREAS[i] === area)); document.title = `${page()[1]}, Krikbuzz admin`;
}

async function load() { data = await api('/overview'); registerContent(data.content); registerSeasons(data.seasons); }
/** Puts the new drawing over the old one and touches only what differs, so nothing flickers. A row of a list is always changed as a whole: its buttons belong to it. */
function morph(a, b) {
  if (a.isEqualNode(b)) return; const same = a.nodeType === 1 && b.nodeType === 1 && a.tagName === b.tagName && !['LI', 'BUTTON'].includes(a.tagName) && a.childNodes.length && a.childNodes.length === b.childNodes.length && a.cloneNode(false).isEqualNode(b.cloneNode(false));
  if (!same) return a.replaceWith(b); const kids = [...b.childNodes]; [...a.childNodes].forEach((x, i) => morph(x, kids[i]));
}
/** Draws the section that is open. A slower answer for a section that was left is dropped. */
async function show(fresh = true, quiet = false) {
  const me = ++turn, [, , draw] = page(); if (fresh) await load(); if (me !== turn) return; const got = await draw(); if (me !== turn || !data) return;
  mark(); const next = got.flat().filter(Boolean), body = $('#body');
  if (quiet) { if (next.length === body.children.length) [...body.children].forEach((x, i) => morph(x, next[i])); else body.replaceChildren(...next); return; }
  const y = scrollY, was = document.activeElement, all = 'button,select,input,textarea', at = body.contains(was) ? [...body.querySelectorAll(all)].indexOf(was) : -1;
  body.replaceChildren(...next); if (at >= 0) body.querySelectorAll(all)[at]?.focus({ preventScroll: true }); scrollTo(0, y); // drawing again keeps the place and the focus
}
const trouble = (x) => { if (!x.out && data) $('#body').replaceChildren(card(null, h('p', { class: 'bad', role: 'alert' }, x.message), h('div', { class: 'row3' }, btn('Try again', () => show().catch(trouble))))); };
addEventListener('hashchange', () => {
  if (!data) return; const open = after; after = null; draft = null; seek = ''; finding = ''; if ($('#dlg').open) $('#dlg').close(); mark();
  const slow = setTimeout(() => $('#body').replaceChildren(head(page()[1])[0], h('div', { class: 'wait', role: 'status', 'aria-label': 'Loading' }, h('i'), h('i'), h('i'))), 150); // drawn at once from what is known, then brought up to date
  show(false).then(() => { scrollTo(0, 0); $('#body').focus({ preventScroll: true }); if (open) open(); else if (page()[3]) return show(true, true); }).catch(trouble).finally(() => clearTimeout(slow));
});
for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { used = Date.now(); if (e === 'pointerdown') pressed = used; }, true);
let used = 0; const IDLE = 30 * 60000; // a panel left open signs itself out
setInterval(async () => { if (!data || Date.now() - used < IDLE) return; try { await api('/logout', 'POST'); } catch { /* the page is closed below either way */ } shut('You were signed out after 30 minutes without use.'); }, 20_000);
async function enter() {
  used = Date.now(); await load(); $('#door').hidden = true; $('#panel').hidden = false; await show(false).catch(trouble);
  clearInterval(timer); timer = setInterval(() => { if (document.hidden || !page()[3] || $('#dlg').open || Date.now() - pressed < 1000) return; show(true, true).then(() => { $('#offline').hidden = true; }, (x) => { if (!x.out) $('#offline').hidden = false; }); }, 5000); // not while a form is open or a finger is on the page
}
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); }); // the Back button must not bring a signed-out panel back
$('#door').hidden = false; $('#email').focus();
