import { clientCode } from './client.js';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../src/app.js';
import { registerContent, registerSeasons, shades, contrast } from '../src/game.js';
import { Simulator } from '../src/simulator.js';

// The admin decides how the app looks, what it says at the top, how the live match runs, and can look back at what was changed.
const PASS = 'Str0ng-Admin-Pass'; let ctx, base, cookie;
const call = async (path, { method = 'GET', body, admin = false, headers = {} } = {}) => { const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(admin ? { cookie, 'x-admin-panel': '1' } : {}), ...headers }, body: body && JSON.stringify(body) }); const text = await r.text(); let b = null; try { b = JSON.parse(text); } catch {} return { status: r.status, body: b, text, headers: r.headers }; };
const adm = (path, method = 'GET', body) => call(`/api/admin${path}`, { method, body, admin: true });
before(async () => { ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 4, secret: 's', redisUrl: null, llm: null, voice: null, adminPassword: PASS, trustProxy: 1 }); await ctx.listen(0); base = `http://127.0.0.1:${ctx.server.address().port}`; cookie = (await call('/api/admin/login', { method: 'POST', body: { email: 'admin@krikbuzz.live', password: PASS } })).headers.get('set-cookie').split(';')[0]; });
after(async () => { registerContent(null); registerSeasons(null); await ctx.close(); });
const look = async () => (await call('/api/matches/demo')).body.content;

test('a theme colour reaches the app as a stylesheet, stays readable, and can be put back', async () => {
  const plain = await call('/look.css'); assert.match(plain.headers.get('content-type'), /text\/css/); assert.equal(plain.headers.get('cache-control'), 'no-cache'); assert.doesNotMatch(plain.text, /--m-red/);
  assert.equal((await adm('/theme', 'PUT', { color: '#0b6b38', page: 'warm' })).status, 200); const css = (await call('/look.css')).text; assert.match(css, /--m-red:#0b6b38/); assert.match(css, /--m-page:#/); assert.deepEqual((await look()).theme, { color: '#0b6b38', page: 'warm' });
  const pale = (await adm('/theme', 'PUT', { color: '#FFEE00' })).body.theme; assert.ok(contrast(pale.color, '#ffffff') >= 4.5, 'white words on it can be read'); assert.ok(contrast(shades(pale.color).deep, shades(pale.color).tint) >= 4.5);
  for (const color of ['red', '#12345', '#d3122e;}body{display:none', { a: 1 }, 7]) assert.equal((await adm('/theme', 'PUT', { color })).status, 400, String(color)); assert.equal((await adm('/theme', 'PUT', { page: 'url(x)' })).status, 400);
  assert.equal((await adm('/theme', 'DELETE')).status, 200); assert.doesNotMatch((await call('/look.css')).text, /--m-red/); assert.equal((await look()).theme, null);
});
test('a notice is shown to fans, ends by itself, and can be taken down', async () => {
  assert.equal((await adm('/notice', 'PUT', { text: 'Finals start at 7 pm', kind: 'info', hours: 24 })).status, 200); const n = (await look()).notice; assert.equal(n.text, 'Finals start at 7 pm'); assert.ok(n.id && n.until > Date.now());
  assert.equal((await adm('/notice', 'PUT', { text: '', kind: 'info', hours: 0 })).status, 400); assert.equal((await adm('/notice', 'PUT', { text: 'Hello there', kind: 'loud', hours: 0 })).status, 400); assert.equal((await adm('/notice', 'PUT', { text: 'Hello there', kind: 'info', hours: 5 })).status, 400);
  const real = Date.now; Date.now = () => real() + 25 * 3600000; try { assert.equal((await look()).notice, null); } finally { Date.now = real; }
  assert.equal((await adm('/notice', 'DELETE')).status, 200); assert.equal((await look()).notice, null);
});
test('the words on the welcome screen can be changed and put back', async () => {
  assert.equal((await adm('/welcome', 'PUT', { title: 'Cricket, ball by ball', sub: 'Live scores for every fan.' })).status, 200); assert.deepEqual((await look()).welcome, { title: 'Cricket, ball by ball', sub: 'Live scores for every fan.' });
  assert.equal((await adm('/welcome', 'PUT', { title: 'x', sub: '' })).status, 400); await adm('/welcome', 'DELETE'); assert.equal((await look()).welcome, null);
});
test('the live match can be paused, slowed and started again, and the assignment call still bowls', async () => {
  assert.equal((await adm('/live', 'PUT', { paused: true, speed: 'slow' })).status, 200); assert.deepEqual((await adm('/overview')).body.live.run, { paused: true, speed: 'slow' }); assert.equal((await adm('/live', 'PUT', { paused: 'no' })).status, 400); assert.equal((await adm('/live', 'PUT', { paused: false, speed: 'warp' })).status, 400);
  let n = 0, run = { paused: true, factor: 1 }; const sim = new Simulator({ store: { takeLease: () => true }, tickMs: 10, pace: () => run }); sim.bowl = () => { n++; }; sim.start(); await new Promise((r) => setTimeout(r, 60)); assert.equal(n, 0); run = { paused: false, factor: 1 }; await new Promise((r) => setTimeout(r, 80)); sim.stop(); assert.ok(n >= 2);
  assert.equal((await adm('/bowl', 'POST', { balls: 1 })).body.bowled, 1); await adm('/live', 'PUT', { paused: false, speed: 'normal' });
});
test('a coming match can be changed in place: the others keep their numbers', async () => {
  const up = (await adm('/overview')).body.upcoming, no = up[3].matchNo, next = up[4]; const r = await adm(`/matches/${no}`, 'PUT', { home: 'india', away: 'england', venue: 'Marine Drive Stadium' }); assert.equal(r.status, 200, r.text);
  const now = (await adm('/overview')).body.upcoming; assert.deepEqual(now[3].teams.map((t) => t.name), ['India', 'England']); assert.match(now[3].venue, /Marine Drive/); assert.equal(now[4].matchNo, next.matchNo); assert.deepEqual(now[4].teams, next.teams);
  assert.equal((await adm(`/matches/${up[0].matchNo - 1}`, 'PUT', { home: 'india', away: 'england', venue: 'Marine Drive Stadium' })).status, 409); assert.equal((await adm(`/matches/${no}`, 'PUT', { home: 'india', away: 'india', venue: 'Marine Drive Stadium' })).status, 400);
});
test('the panel keeps a list of what was changed, without private details, and fans never get it', async () => {
  await adm('/news', 'POST', { title: 'Gates open early', summary: 'Come at noon for a good seat.' }); const log = (await adm('/overview')).body.log; assert.match(log[0].text, /Gates open early/); assert.ok(log.length <= 60 && log[0].ts); assert.doesNotMatch(JSON.stringify(log), /@/);
  assert.doesNotMatch((await call('/api/matches/demo')).text, /Gates open early/);
});
test('nobody but the admin can change any of it', async () => { for (const [m, p] of [['PUT', 'theme'], ['DELETE', 'theme'], ['PUT', 'notice'], ['DELETE', 'notice'], ['PUT', 'welcome'], ['PUT', 'live'], ['PUT', 'matches/9']]) assert.equal((await call(`/api/admin/${p}`, { method: m, body: {} })).status, 401, p); });
test('guessing one password from many addresses is stopped too, while the owner’s own address still gets in', async () => {
  const go = (path, body, ip) => call(path, { method: 'POST', body, headers: { 'x-forwarded-for': ip } }).then((r) => r.status); await go('/api/auth/signup', { email: 'own@x.dev', password: 'password123', name: 'O' }, '9.9.9.9');
  let last; for (let i = 0; i < 31; i++) last = await go('/api/auth/login', { email: 'own@x.dev', password: `wrong-${i}-pass` }, `10.0.${i}.1`); assert.equal(last, 429); assert.equal(await go('/api/auth/login', { email: 'own@x.dev', password: 'password123' }, '9.9.9.9'), 200);
});
test('the fan app loads the look before it draws, and wickets and errors stay red in every theme', () => {
  const html = readFileSync('public/index.html', 'utf8'); assert.ok(html.indexOf('/look.css') > html.indexOf('/pages.css')); assert.match(readFileSync('public/sw.js', 'utf8'), /'\/look\.css'/);
  const css = readFileSync('public/pages.css', 'utf8'); assert.match(css, /\.mo-card\.out\{background:#a80f26\}/); assert.match(css, /\.error\{color:var\(--m-red-t,#a3102a\)\}/);
});
test('what the open app does when the admin changes something only calls things that exist, and a paused match says so', async () => {
  const js = clientCode, line = js.split('\n').find((l) => l.includes("m.type === 'fixtures'"));
  for (const [, f] of line.matchAll(/(?<![.\w])([a-z]\w*)\(/g)) if (!['if', 'learn'].includes(f)) assert.match(js, new RegExp(`(function ${f}\\(|(const|let) ${f} =|, ${f} = |import .*\\b${f}\\b)`), f);
  await adm('/live', 'PUT', { paused: true, speed: 'normal' }); assert.equal((await look()).paused, true); await adm('/live', 'PUT', { paused: false, speed: 'normal' }); assert.equal((await look()).paused, false); assert.match(js, /Play is paused/);
});

test('no speed the admin can choose breaks the rule of at least one ball every 3 seconds', async () => {
  const { SPEEDS } = await import('../src/content.js'), { Simulator } = await import('../src/simulator.js'), usual = new Simulator({}).tickMs;
  for (const [name, factor] of Object.entries(SPEEDS)) assert.ok(usual * factor <= 2900, `${name}: a ball every ${usual * factor} ms`); assert.ok(SPEEDS.slow > SPEEDS.normal && SPEEDS.normal > SPEEDS.fast);
});
