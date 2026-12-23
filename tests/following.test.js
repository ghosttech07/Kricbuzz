import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../src/app.js';
import { rankings, playerProfile } from '../src/stats.js';
import { currentSeries, teamNow, TEAMS, registerSeasons, seriesOf } from '../src/game.js';

const at = (s) => Date.parse(`${s}T12:00:00Z`), src = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url), 'utf8'), app = src('app.js');
const body = (n) => app.slice(app.indexOf(`function ${n}(`), app.indexOf('\n}\n', app.indexOf(`function ${n}(`)));
let ctx, base, token, other;
const call = (path, { method = 'GET', t = token, body: b, type = 'application/json' } = {}) => fetch(base + path, { method, headers: { ...(b ? { 'content-type': type } : {}), ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: b });
const join = async (email) => (await (await call('/api/auth/signup', { method: 'POST', t: null, body: JSON.stringify({ email, password: 'demo-pass-1', name: 'Asha' }) })).json()).token;
before(async () => { ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 4, oversPerInnings: 3, secret: 's' }); await ctx.listen(0); base = `http://127.0.0.1:${ctx.server.address().port}`; token = await join('a@f.dev'); other = await join('b@f.dev'); });
after(() => ctx.close());

test('the Matches page names the live series first, then what is on or starts within two weeks, and nothing older or later', () => {
  const s = currentSeries(at('2026-12-23'), 'domestic-t20').map((x) => x.slug);
  assert.equal(s[0], 'domestic-t20');
  assert.deepEqual([...s].sort(), ['australia-women-v-india-women', 'big-bash', 'domestic-t20', 'india-women-v-australia-women', 'new-zealand-v-england']);
  assert.ok(!s.includes('ipl')); assert.equal(new Set(s).size, s.length);
  assert.match(body('renderHomeBody'), /currentSeries\(/); assert.doesNotMatch(body('renderHomeBody'), /SERIES\.map/);
});

test('a team is either playing, up next, or waiting for its next series', () => {
  const on = ['big-bash', 'domestic-t20', 'india-women-v-australia-women'];
  try {
    registerSeasons([{ from: 1, slugs: on }]);
    const live = seriesOf(1).teams.find((t) => teamNow(t.slug, 1, at('2026-12-23')).live); assert.ok(live);
    const soon = teamNow('india-women', 1, at('2026-12-23')); assert.ok(soon.matchNo >= 1); assert.equal(soon.series.slug, 'india-women-v-australia-women');
    const off = teamNow('mumbai-indians', 1, at('2026-12-23'));
    assert.equal(off.matchNo, null); assert.equal(off.next.slug, 'ipl'); assert.equal(new Date(off.next.start).toISOString().slice(0, 10), '2027-03-20');
  } finally { registerSeasons(null); }
});

test('men and women are ranked separately, best first, and one lucky innings does not win', () => {
  const [m, m2] = TEAMS.find((t) => t.slug === 'india').players, w = TEAMS.find((t) => t.slug === 'india-women').players[0];
  const row = (name, innings, runs, balls) => ({ name, innings, runs, balls, fours: 0, sixes: 0, out: true });
  const bat = [...Array.from({ length: 10 }, (_, i) => row(m, i + 1, 24, 14)), row(m2, 1, 30, 14), row(w, 2, 20, 12)];
  const bowl = [{ name: m2, innings: 3, runs: 6, balls: 12, wickets: 3 }];
  const r = rankings(bat, bowl);
  assert.deepEqual(r.men.batting.map((x) => x.name), [m, m2]); assert.deepEqual(r.women.batting.map((x) => x.name), [w]);
  assert.equal(r.men.bowling[0].name, m2); assert.deepEqual(r.men.allRounders.map((x) => x.name), [m2]); // needs runs and wickets
  for (const x of [...r.men.batting, ...r.men.bowling]) assert.ok(Number.isInteger(x.rating) && x.rating > 0 && x.rating <= 1000);
  assert.equal(r.men.batting[0].rank, 1);
});

test('a player shows how the last match went, with bat and ball', () => {
  const n = TEAMS[0].players[0], p = playerProfile(n, [{ name: n, innings: 5, runs: 12, balls: 8, fours: 1, sixes: 0, out: false }], [{ name: n, innings: 2, runs: 9, balls: 6, wickets: 1 }]);
  assert.deepEqual(p.last, { matchNo: 3, bat: { runs: 12, balls: 8, out: false }, bowl: null });
});

test('several players can be read at once, unknown names are skipped, and the list is capped', async () => {
  const names = TEAMS[0].players.slice(0, 2);
  const r = await (await call(`/api/players?names=${encodeURIComponent([...names, 'Nobody Here'].join(','))}`)).json();
  assert.deepEqual(r.players.map((p) => p.name), names); assert.ok('ranks' in r.players[0]);
  assert.equal((await call(`/api/players?names=${Array(60).fill('x').join(',')}`)).status, 400);
  const k = await (await call('/api/rankings')).json(); assert.deepEqual(Object.keys(k.men), ['teams', 'batting', 'bowling', 'allRounders']); assert.equal(k.simulated, true);
});

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
test('a profile photo is private to its owner, stored encrypted, and can be removed', async () => {
  assert.equal((await call('/api/me/photo')).status, 204);
  assert.equal((await call('/api/me/photo', { method: 'PUT', body: JPG, type: 'image/jpeg' })).status, 200);
  const g = await call('/api/me/photo'); assert.equal(g.headers.get('content-type'), 'image/jpeg'); assert.match(g.headers.get('cache-control'), /no-store/);
  assert.deepEqual(Buffer.from(await g.arrayBuffer()), JPG);
  assert.equal((await call('/api/me/photo', { t: other })).status, 204); assert.equal((await call('/api/me/photo', { t: null })).status, 401);
  const raw = ctx.store.db.prepare('SELECT data FROM photos').get().data; assert.ok(raw.startsWith('v1.')); assert.ok(!raw.includes(JPG.toString('base64').slice(0, 40)));
  assert.equal((await call('/api/me/photo', { method: 'DELETE' })).status, 204); assert.equal((await call('/api/me/photo')).status, 204);
});

test('a photo must really be a picture, and must be sent already shrunk', async () => {
  const put = (b, type = 'image/jpeg') => call('/api/me/photo', { method: 'PUT', body: b, type });
  assert.equal((await put(Buffer.from('<svg onload=alert(1)>'))).status, 415);
  assert.equal((await put(Buffer.from('<svg/>'), 'image/svg+xml')).status, 415);
  assert.equal((await put(Buffer.concat([JPG, Buffer.alloc(1_200_000)]))).status, 413);
  assert.equal((await call('/api/me/photo', { method: 'PUT', body: JPG, type: 'image/jpeg', t: null })).status, 401);
});

test('Account has followed teams, followed players, rankings, a notifications switch and a photo with a 20 MB limit', () => {
  for (const x of ['#/teams', '#/players', '#/rankings', '#/tickets', '#/ask']) assert.ok(body('moreCard').includes(x), x);
  assert.match(body('settingsCard'), /setAlerts\(/); assert.match(app, /const PHOTO_MAX = 20 \* 1024 \* 1024/); assert.match(body('pickPhoto'), /file\.size > PHOTO_MAX/);
  for (const p of ['rankings']) assert.match(body('parseRoute'), new RegExp(`'${p}'`));
  assert.match(body('signOut'), /S\.photo = null/);
});

test('See all is one year at a time, month by month, with dates and a state on every series', () => {
  assert.match(body('seriesListView'), /calendar\(/); assert.match(body('seriesListView'), /seriesOn\(/); assert.match(body('parseRoute'), /\\d\{4\}/);
});

test('a tour shows the series being played now: wins, matches played out of the length, and who leads', async () => {
  const { tourScore } = await import('../src/stats.js');
  const t = TEAMS.filter((x) => ['india', 'australia'].includes(x.slug)), m = (a, b) => ({ teams: [{ name: 'India', runs: a }, { name: 'Australia', runs: b }] });
  const go = (list) => tourScore(t, list.reverse(), 3); // given oldest first here
  assert.deepEqual(go([m(5, 1)]), { won: [1, 0], played: 1, of: 3, line: 'IND lead by 1 match' });
  assert.equal(go([m(5, 1), m(1, 5)]).line, 'Series level at 1–1');
  assert.equal(go([m(5, 1), m(1, 5), m(6, 2)]).line, 'IND won the series 2–1');
  assert.deepEqual(go([m(5, 1), m(5, 1), m(5, 1), m(1, 5)]), { won: [0, 1], played: 1, of: 3, line: 'AUS lead by 1 match' }); // the next series starts again
  assert.equal(go([]).line, 'No matches played yet'); assert.equal(go([m(3, 3), m(3, 3), m(3, 3)]).line, 'Series drawn 0–0');
  assert.match(body('seriesScore'), /played/); assert.match(body('seriesScore'), /\.short/);
});

test('Account says just Players and Teams, with nothing under them', () => {
  assert.match(body('moreCard'), /row\('user', 'Players', null, '#\/players'\)/); assert.match(body('moreCard'), /row\('star', 'Teams', null, '#\/teams'\)/);
  assert.match(body('parseRoute'), /'players'/); assert.match(body('parseRoute'), /'teams'/);
});

test('Players and Teams each have a search, the follow list, trending and most searched', () => {
  for (const x of ["type: 'search'", "'Following'", "'Trending'", "'Most searched'", 'followBtn(']) assert.ok(body('peopleView').includes(x), x);
});

test('searches are counted once per visitor, only for real players and teams, and the most searched comes first', async () => {
  const hit = (kind, id) => call('/api/popular', { method: 'POST', t: null, body: JSON.stringify({ kind, id }) });
  const [p, q] = TEAMS[0].players;
  assert.equal((await hit('player', p)).status, 204); await hit('player', p); await hit('team', 'india');
  for (const [k, id] of [['player', 'Nobody Here'], ['team', 'nope'], ['x', p], ['player', null]]) assert.equal((await hit(k, id)).status, 400);
  ctx.store.addSearch('player', q); ctx.store.addSearch('player', q);
  const d = await (await call('/api/popular')).json();
  assert.deepEqual(d.players.searched.map((x) => [x.id, x.n]), [[q, 2], [p, 1]]); assert.deepEqual(d.teams.searched.map((x) => [x.id, x.n]), [['india', 1]]);
});

test('trending looks only at the latest matches', async () => {
  const { trending } = await import('../src/stats.js'); const [a, b] = TEAMS[0].players;
  const bat = [{ name: a, innings: 1, runs: 90 }, { name: b, innings: 59, runs: 30 }], bowl = [{ name: b, innings: 60, wickets: 1 }];
  const res = Array.from({ length: 30 }, (_, i) => ({ matchNo: 30 - i, teams: [{ name: 'India', runs: 5 }, { name: 'Australia', runs: i < 20 ? 3 : 9 }] }));
  const t = trending(bat, bowl, res);
  assert.deepEqual(t.players.map((x) => [x.id, x.note]), [[b, '30 runs, 1 wicket lately']]);
  assert.deepEqual(t.teams[0], { id: 'india', note: 'Won 20 of last 20' });
});

test('Tickets, ICC rankings and Ask AI are plain rows with nothing under them', () => {
  for (const [name, link] of [['Tickets', 'tickets'], ['ICC rankings', 'rankings'], ['Ask AI', 'ask']]) assert.ok(body('moreCard').includes(`'${name}', null, '#/${link}'`), name);
  assert.match(app, /RANKS = \[\['teams', 'Teams'\]/); assert.match(body('rankingsView'), /not official ICC/); // the page still says where the numbers come from
});

test('team rankings cover the national sides only, men and women apart, best record first', () => {
  const m = (a, b, x, y) => ({ matchNo: 1, teams: [{ name: a, runs: x }, { name: b, runs: y }] });
  const r = rankings([], [], [m('India', 'Australia', 9, 1), m('India', 'England', 9, 1), m('England', 'Australia', 6, 5), m('India Women', 'England Women', 1, 9), m('Mumbai', 'Delhi', 9, 1), m('India U19', 'Japan U19', 9, 1)]);
  assert.deepEqual(r.men.teams.map((x) => x.name), ['India', 'England', 'Australia']); assert.deepEqual(r.women.teams.map((x) => x.name), ['England Women', 'India Women']);
  assert.equal(r.men.teams[0].note, 'Won 2 of 2'); assert.ok(r.men.teams[0].rating > r.men.teams[1].rating); assert.equal(r.men.teams[0].slug, 'india');
});

test('every month in the series list can be minimized, and stays that way next time', () => {
  assert.match(body('seriesListView'), /monthBox\(/);
  const m = body('monthBox'); assert.match(m, /h\('details'/); assert.match(m, /h\('summary'/); assert.match(m, /ontoggle/); assert.match(m, /kb_months/);
});

test('head to head shows the series a match belongs to, not the one being played now', async () => {
  const { seriesAround } = await import('../src/stats.js');
  const done = [40, 30, 22, 14, 9, 3].map((matchNo) => ({ matchNo })), nos = (x) => x.map((r) => r.matchNo); // newest first, three to a series
  assert.deepEqual(nos(seriesAround(9, done, 3)), [14, 9, 3].filter((n) => n <= 14)); assert.deepEqual(nos(seriesAround(3, done, 3)), [14, 9, 3]);
  assert.deepEqual(nos(seriesAround(30, done, 3)), [40, 30, 22]);
  assert.deepEqual(nos(seriesAround(50, done, 3)), []); // the first match of the next series
  assert.deepEqual(nos(seriesAround(50, done.slice(1), 3, 0)), [30, 22]); // the last match of a series still being played
  assert.deepEqual(nos(seriesAround(60, done.slice(1), 3, 1)), []); // one more is still to come before it, so it starts a new series
});

test('the series endpoint takes ?match= for a tour, and ignores it when the match is from elsewhere', () => {
  const src = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8'), app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(src, /seriesOf\(no\)\.slug === s\.slug\) \{/); assert.match(app, /\/series\/\$\{slug\}\?match=\$\{no\}/);
});
