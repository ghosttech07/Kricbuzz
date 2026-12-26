import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../src/app.js';
import { backfill } from '../src/simulator.js';
import { mulberry32, TEAMS, SERIES, calendar, fixtureOf, seriesOf, registerSeasons, registerContent } from '../src/game.js';

// What the admin can change besides matches: series, player lists, news, rankings, AI reports, and which parts of the app are on.
const PASS = 'Str0ng-Admin-Pass', DAY = 86400000, now = Date.now(), iso = (t) => new Date(t).toISOString().slice(0, 10);
let ctx, base, cookie, fan;
const call = async (path, { method = 'GET', token, body, admin = false } = {}) => {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(admin ? { cookie, 'x-admin-panel': '1' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) });
  const text = await r.text(); let b = null; try { b = JSON.parse(text); } catch {} return { status: r.status, body: b, text, headers: r.headers };
};
const adm = (path, method = 'GET', body) => call(`/api/admin${path}`, { method, body, admin: true });
before(async () => {
  ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 4, secret: 's', redisUrl: null, llm: null, voice: null, adminEmail: 'boss@x.dev', adminPassword: PASS, calendar: () => now });
  backfill(ctx.store, { matches: 12, rng: mulberry32(7), oversLimit: ctx.store.oversLimit });
  await ctx.listen(0); base = `http://127.0.0.1:${ctx.server.address().port}`;
  fan = (await call('/api/auth/signup', { method: 'POST', body: { email: 'secret.fan@x.dev', password: 'password123', name: 'Asha' } })).body.token;
  cookie = (await call('/api/admin/login', { method: 'POST', body: { email: 'boss@x.dev', password: PASS } })).headers.get('set-cookie').split(';')[0];
});
after(async () => { registerContent(null); registerSeasons(null); await ctx.close(); });
const cur = async () => (await call('/api/matches/demo')).body.matchNo;

test('opening /admin always asks for the password: the page ends the session this browser had', async () => {
  const r = await call('/admin'); const c = r.headers.get('set-cookie'); assert.match(c, /^kb_admin=;/); assert.match(c, /Max-Age=0/); assert.match(c, /Path=\/api\/admin/);
  assert.doesNotMatch(readFileSync('public/admin.js', 'utf8'), /^open\(\)/m); // the script never opens the panel by itself
});

test('every new endpoint is closed without the panel session', async () => {
  for (const [m, p] of [['POST', '/series'], ['DELETE', '/series/ipl'], ['POST', '/series/ipl/back'], ['POST', '/squads/india/players'], ['PUT', '/squads/india/players/x'], ['DELETE', '/squads/india/players/x'], ['GET', '/news'], ['POST', '/news'], ['PUT', '/news/a'], ['DELETE', '/news/a'], ['GET', '/predictions'], ['GET', '/rankings/men/teams'], ['PUT', '/rankings/men/teams'], ['GET', '/reports'], ['GET', '/reports/1/recap'], ['PUT', '/reports/1/recap'], ['POST', '/reports/1/recap/again'], ['PUT', '/sections/chat']]) {
    assert.equal((await call(`/api/admin${p}`, { method: m, token: fan, body: m === 'GET' ? undefined : {} })).status, 401, `${m} ${p}`);
  }
});

test('a series the admin adds is on the calendar, has its own table and gets matches soon', async () => {
  const body = { name: 'Diwali Cup', host: 'India', teams: ['mumbai-indians', 'lahore-qalandars', 'sydney-sixers', 'chennai-super-kings'], start: iso(now), end: iso(now + 10 * DAY) };
  const r = await adm('/series', 'POST', body); assert.equal(r.status, 201, r.text); assert.equal(r.body.series.slug, 'diwali-cup');
  assert.ok(calendar(new Date(now).getUTCFullYear()).some((x) => x.slug === 'diwali-cup'));
  const page = (await call('/api/series/diwali-cup')).body; assert.equal(page.name, 'Diwali Cup'); assert.equal(page.table.length, 4);
  const no = await cur(), soon = Array.from({ length: 8 }, (_, i) => no + 1 + i).filter((n) => seriesOf(n).slug === 'diwali-cup'); assert.ok(soon.length >= 2, 'its first matches are close');
  assert.ok(Array.from({ length: 500 }, (_, i) => no + 21 + i).some((n) => seriesOf(n).slug === 'diwali-cup'), 'and it stays in the rotation');
  assert.equal((await call('/api/matches/demo')).body.content.series[0].slug, 'diwali-cup'); assert.equal((await call('/api/series/diwali-cup/table')).status, 200);
  assert.equal((await adm('/series', 'POST', body)).status, 409);
  assert.equal((await call(`/api/matches/demo/events/${soon[0]}`)).body.competition, 'Diwali Cup');
});

test('a series that makes no sense is refused', async () => {
  const good = { name: 'Good Cup', host: 'India', teams: ['india', 'australia'], start: iso(now), end: iso(now + DAY) };
  for (const bad of [{ name: 'x' }, { name: '<b>hi</b>' }, { name: 'International T20' }, { name: 'IPL' }, { host: 'Mars' }, { teams: ['india'] }, { teams: ['india', 'india'] }, { teams: ['india', 'india-women'] }, { teams: ['india', 'nope'] }, { teams: 'india' }, { start: 'soon' }, { end: iso(now - 9 * DAY) }, { start: iso(now + 5 * DAY) }]) {
    const r = await adm('/series', 'POST', { ...good, ...bad }); assert.ok(r.status === 400 || r.status === 409, `${JSON.stringify(bad)} ${r.status}`);
  }
});

test('removing a series takes it off the calendar and out of the coming matches, and it can be put back', async () => {
  assert.equal((await adm('/series/diwali-cup', 'DELETE')).status, 200);
  assert.ok(!calendar(new Date(now).getUTCFullYear()).some((x) => x.slug === 'diwali-cup'));
  const no = await cur(); for (let n = no + 1; n <= no + 20; n++) assert.notEqual(seriesOf(n).slug, 'diwali-cup');
  assert.equal((await adm('/series/diwali-cup/back', 'POST')).status, 200); assert.ok(calendar(new Date(now).getUTCFullYear()).some((x) => x.slug === 'diwali-cup'));
  assert.equal((await adm('/series/nope', 'DELETE')).status, 404);
  const all = SERIES.map((s) => s.slug); let last; for (const s of all) last = await adm(`/series/${s}`, 'DELETE').then((r) => (r.status === 409 ? r : last)); assert.equal(last.status, 409); // something must always be playing
  for (const s of all) await adm(`/series/${s}/back`, 'POST');
});

const sq = (slug, name = '') => `/squads/${slug}/players${name ? `/${encodeURIComponent(name)}` : ''}`;
test('a player can be replaced: the new name is used everywhere, old scorecards included', async () => {
  const done = (await call('/api/matches/demo/results')).body.results[0], team = TEAMS.find((t) => t.name === done.teams[0].name), old = team.players[0], names = ['Zed Testplayer', ...team.players.slice(1)];
  const r = await adm(sq(team.slug, old), 'PUT', { name: 'Zed Testplayer' }); assert.equal(r.status, 200, r.text); assert.equal(team.players[0], 'Zed Testplayer');
  const p = await call('/api/players/Zed%20Testplayer'); assert.equal(p.status, 200); assert.ok(p.body.batting.innings >= 1, 'keeps the record'); assert.equal((await call(`/api/players/${encodeURIComponent(old)}`)).status, 404);
  const balls = (await call('/api/matches/demo/balls?since=0')).text; assert.ok(!balls.includes(`"batter":"${old}"`)); assert.ok(balls.includes('Zed Testplayer'));
  assert.deepEqual((await call('/api/matches/demo')).body.content.squads[team.slug], names);
  for (const bad of [TEAMS.find((t) => t !== team).players[3], names[1], '<img src=x>', 5, 'ab', '']) assert.equal((await adm(sq(team.slug, names[0]), 'PUT', { name: bad })).status, 400);
  assert.equal((await adm(sq('nope', names[0]), 'PUT', { name: 'Some One' })).status, 404); assert.equal((await adm(sq(team.slug, 'Not Here'), 'PUT', { name: 'Some One' })).status, 404);
});

test('players can be added to any team and removed again: they are in the squad, not in matches already played', async () => {
  const t = TEAMS.find((x) => x.slug === 'india-women'), eleven = [...t.players], add = (name, role = 'Spinner', slug = t.slug) => adm(sq(slug), 'POST', { name, role });
  assert.equal((await add('Newest Player')).status, 201); assert.equal((await add('Second Newcomer', 'All-rounder')).status, 201); assert.deepEqual(t.players, eleven);
  const squad = (await call(`/api/teams/${t.slug}`)).body.squad; assert.equal(squad.length, 13); assert.deepEqual(squad[11], { name: 'Newest Player', role: 'Spinner', captain: false, keeper: false });
  const p = await call('/api/players/Newest%20Player'); assert.equal(p.status, 200); assert.equal(p.body.role, 'Spinner'); assert.equal(p.body.batting.innings, 0); assert.equal((await call('/api/players?names=Newest%20Player')).body.players.length, 1);
  assert.equal((await call('/api/matches/demo')).body.content.bench[t.slug].length, 2, 'the app hears about them');
  for (const [n, r] of [['newest player'], [eleven[2]], ['<b>x</b>'], [7], ['Good Name', 'Mascot'], ['Good Name', null]]) assert.equal((await add(n, r)).status, 400, String(n)); assert.equal((await add('Newest Player', 'Spinner', 'india')).status, 400); assert.equal((await add('Good Name', 'Spinner', 'nope')).status, 404);
  assert.equal((await adm(sq(t.slug, 'Newest Player'), 'PUT', { name: 'Renamed Player', role: 'Fast bowler' })).status, 200); assert.equal((await call('/api/players/Renamed%20Player')).body.role, 'Fast bowler');
  assert.equal((await adm(sq(t.slug, 'Renamed Player'), 'DELETE')).status, 200); assert.equal((await call('/api/players/Renamed%20Player')).status, 404);
  const r = await adm(sq(t.slug, eleven[3]), 'DELETE'); assert.equal(r.status, 200, r.text); assert.equal(r.body.instead, 'Second Newcomer'); assert.equal(t.players[3], 'Second Newcomer'); assert.equal((await call(`/api/teams/${t.slug}`)).body.squad.length, 11);
  assert.equal((await adm(sq(t.slug, eleven[0]), 'DELETE')).status, 409, 'a team keeps at least 11'); assert.equal((await adm(sq(t.slug, 'Not Here'), 'DELETE')).status, 404);
  for (let i = 0; i < 19; i++) assert.equal((await add(`Reserve ${'abcdefghijklmnopqrs'[i]}`)).status, 201); assert.equal((await add('One Toomany')).status, 409);
});

test('news: the admin writes, changes and removes stories, and hides automatic ones', async () => {
  const a = await adm('/news', 'POST', { title: 'Tickets for the final', summary: 'The final is on Sunday & <b>gates</b> open at noon.' }); assert.equal(a.status, 201, a.text);
  let list = (await call('/api/news')).body.articles; assert.equal(list[0].title, 'Tickets for the final'); assert.equal(list[0].kind, 'post'); assert.deepEqual(list[0].teams, []);
  assert.equal((await adm(`/news/${a.body.post.id}`, 'PUT', { title: 'Final on Sunday', summary: 'Gates open at noon for everyone.' })).status, 200);
  const auto = list.find((x) => x.kind === 'result'); assert.equal((await adm(`/news/${auto.id}/hide`, 'PUT', { hidden: true })).status, 200);
  list = (await call('/api/news')).body.articles; assert.equal(list[0].title, 'Final on Sunday'); assert.ok(!list.some((x) => x.id === auto.id));
  assert.ok((await adm('/news')).body.auto.find((x) => x.id === auto.id).hidden);
  await adm(`/news/${auto.id}/hide`, 'PUT', { hidden: false }); assert.ok((await call('/api/news')).body.articles.some((x) => x.id === auto.id));
  assert.equal((await adm(`/news/${a.body.post.id}`, 'DELETE')).status, 200); assert.notEqual((await call('/api/news')).body.articles[0].kind, 'post');
  for (const bad of [{}, { title: 'ok title', summary: '' }, { title: 'x'.repeat(200), summary: 'long enough text' }]) assert.equal((await adm('/news', 'POST', bad)).status, 400);
});

test('predictions: the admin sees how fans are picking, as totals, with no email', async () => {
  const m = (await call('/api/matches/demo')).body; assert.equal((await call('/api/matches/demo/predictions', { method: 'POST', token: fan, body: { innings: m.innings, over: m.nextOver, bucket: '6-10' } })).status, 201);
  const r = await adm('/predictions'); assert.equal(r.status, 200); assert.deepEqual(r.body.open.counts, { '0-5': 0, '6-10': 1, '11+': 0 }); assert.equal(r.body.open.over, m.nextOver); assert.equal(r.body.top[0].name, 'Asha'); assert.doesNotMatch(r.text, /@|email|phone/);
  for (let i = 0; i < 14; i++) await adm('/bowl', 'POST', { balls: 1 });
  const row = (await adm('/predictions')).body.recent[0]; assert.equal(row.counts['6-10'], 1); assert.ok(['0-5', '6-10', '11+'].includes(row.actual));
});

test('rankings: the admin sets the points for a team or a player, and can go back to the worked-out ones', async () => {
  assert.equal((await adm('/rankings/men/teams', 'PUT', { name: 'Japan', rating: 999 })).status, 400); // not one of the ranked countries
  const r = await adm('/rankings/men/teams', 'PUT', { name: 'New Zealand', rating: 300 }); assert.equal(r.status, 200, r.text);
  let t = (await call('/api/rankings')).body; assert.equal(t.men.t20i.teams[0].name, 'New Zealand'); assert.equal(t.men.t20i.teams[0].rating, 300); assert.equal(t.men.t20i.teams[0].rank, 1); assert.deepEqual(t.men.t20i.teams.map((x) => x.rank), t.men.t20i.teams.map((_, i) => i + 1)); assert.equal(t.edited, true);
  const who = TEAMS.find((x) => x.slug === 'india').players[1]; await adm('/rankings/men/batting', 'PUT', { name: who, rating: 990 });
  assert.equal((await call('/api/rankings')).body.men.t20i.batting[0].name, who); assert.equal((await call(`/api/players/${encodeURIComponent(who)}`)).body.ranks.batting, 1);
  for (const [n, k] of [['New Zealand', 'teams'], [who, 'batting']]) await adm(`/rankings/men/${k}`, 'PUT', { name: n, rating: null });
  t = (await call('/api/rankings')).body; assert.equal(t.edited, false); assert.ok((t.men.t20i.teams[0]?.rating ?? 0) !== 300);
  for (const bad of [{ name: 'India Women', rating: 5 }, { name: 'India', rating: 0 }, { name: 'India', rating: 1.5 }, { name: 'India', rating: '9' }, { rating: 5 }]) assert.equal((await adm('/rankings/men/teams', 'PUT', bad)).status, 400);
  assert.equal((await adm('/rankings/women/teams?format=odi', 'PUT', { name: 'Nepal Women', rating: 400 })).status, 200); t = (await call('/api/rankings')).body; assert.equal(t.women.odi.teams[0].name, 'Nepal Women'); assert.notEqual(t.women.t20i.teams[0].name, 'Nepal Women'); await adm('/rankings/women/teams?format=odi', 'PUT', { name: 'Nepal Women', rating: null });
  assert.equal((await adm('/rankings/women/teams?format=test')).status, 404); assert.equal((await adm('/rankings/men/teams?format=__proto__')).status, 404);
  assert.equal((await adm('/rankings/men/nope', 'PUT', { name: 'India', rating: 5 })).status, 404);
});

test('AI reports: the admin reads, rewrites and restores the written recap and the spoken summary', async () => {
  const list = (await adm('/reports')).body.reports; assert.ok(list.length >= 5); assert.match(list[0].teams[0].logo, /^\/teams\//); const no = list[0].matchNo;
  const was = (await adm(`/reports/${no}/recap`)).body; assert.ok(was.text.length > 20); assert.equal(was.by, 'built-in');
  const text = 'A match for the ages, told by the editor of Krikbuzz.';
  assert.equal((await adm(`/reports/${no}/recap`, 'PUT', { text })).status, 200); assert.equal((await call(`/api/matches/demo/events/${no}/recap`)).body.text, text); assert.equal((await adm(`/reports/${no}/recap`)).body.by, 'you');
  assert.equal((await adm(`/reports/${no}/en`, 'PUT', { text })).status, 200); assert.equal((await call(`/api/matches/demo/events/${no}/summary?lang=en`)).body.text, text);
  assert.equal((await adm(`/reports/${no}/recap/again`, 'POST')).status, 200); assert.equal((await call(`/api/matches/demo/events/${no}/recap`)).body.text, was.text);
  assert.equal((await adm(`/reports/${no}/fr`)).status, 404); assert.equal((await adm('/reports/99999/recap')).status, 404); assert.equal((await adm(`/reports/${no}/recap`, 'PUT', { text: 'x' })).status, 400);
});

test('a part of the app that is switched off is closed on the server too, and the rest keeps working', async () => {
  const past = (await call('/api/matches/demo/results')).body.results[0].matchNo;
  const probes = { news: '/api/news', chat: '/api/matches/demo/chat', play: '/api/matches/demo/leaderboard', rankings: '/api/rankings', tests: '/api/tests', real: '/api/real-match', recap: `/api/matches/demo/events/${past}/recap`, voice: `/api/matches/demo/events/${past}/summary` };
  for (const [k, p] of Object.entries(probes)) {
    assert.equal((await call(p)).status, 200, k); assert.equal((await adm(`/sections/${k}`, 'PUT', { on: false })).status, 200);
    const off = await call(p); assert.equal(off.status, 403, k); assert.equal(off.body.error.code, 'switched_off'); assert.ok((await call('/api/matches/demo')).body.content.hidden.includes(k)); assert.equal((await call('/api/matches/demo/balls?since=0')).status, 200);
    await adm(`/sections/${k}`, 'PUT', { on: true }); assert.equal((await call(p)).status, 200, k);
  }
  for (const [k, p, body] of [['ask', '/api/matches/demo/ask', { question: 'Who is batting?' }], ['tickets', `/api/matches/demo/events/${(await cur()) + 1}/tickets`, { stand: 'x', qty: 1 }]]) {
    await adm(`/sections/${k}`, 'PUT', { on: false }); assert.equal((await call(p, { method: 'POST', token: fan, body })).status, 403, k); assert.equal((await call('/api/me/tickets', { token: fan })).status, 200);
    await adm(`/sections/${k}`, 'PUT', { on: true }); assert.notEqual((await call(p, { method: 'POST', token: fan, body })).status, 403, k);
  }
  assert.equal((await adm('/sections/login', 'PUT', { on: false })).status, 404); assert.equal((await adm('/sections/chat', 'PUT', { on: 'no' })).status, 400);
});

test('fixtures always resolve, even when a schedule names a series this copy does not know', () => { registerSeasons([{ from: 1, slugs: ['ghost-cup'] }]); assert.ok(fixtureOf(7).teams.length === 2); });

test('AI reports show how many fans liked the spoken summaries, as totals only, and a vote is worth a backup', async () => {
  const d = (await adm('/reports')).body, no = d.reports[0].matchNo; assert.equal(d.voice, false, 'no voice key here'); assert.deepEqual(d.votes.en, { up: 0, down: 0 }); assert.deepEqual(Object.keys(d.votes).sort(), ['en', 'hi', 'kn', 'ta', 'te']);
  const mark = ctx.store.peopleMark(); for (const [lang, up] of [['en', true], ['en', true], ['en', false], ['hi', true]]) assert.equal((await call(`/api/matches/demo/events/${no}/summary/vote`, { method: 'POST', body: { lang, up } })).status, 204);
  const r = await adm('/reports'); assert.deepEqual(r.body.votes.en, { up: 2, down: 1 }); assert.deepEqual(r.body.votes.hi, { up: 1, down: 0 }); assert.doesNotMatch(r.text, /secret\.fan/); assert.notEqual(ctx.store.peopleMark(), mark);
  assert.equal((await call('/api/admin/reports')).status, 401);
});
