import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const body = (name) => app.slice(app.indexOf(`function ${name}(`), app.indexOf('\n}\n', app.indexOf(`function ${name}(`)));

test('Summary shows the batters, the partnership, the bowlers, this over, then commentary', () => {
  const live = body('livePanel'), at = ['batTable(', 'Current partnership', 'bowlTable(', 'overCard(', "'Commentary'"].map((s) => live.indexOf(s));
  assert.ok(at.every((i) => i >= 0), `missing: ${at}`);
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
});

test('Statistics leads with partnerships, the over chart and the two teams, and keeps every analysis card', () => {
  const live = body('statsPanel'), at = ['partnershipCards(', 'overChart(', 'sideBySide(', 'insightCards(', 'liveStory(', 'factsCard(', 'trackCards('].map((s) => live.indexOf(s));
  assert.ok(at.every((i) => i >= 0), `missing: ${at}`);
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
});

test('live and finished matches have the same sections in the same order, and everything else on a live match opens from Summary', () => {
  const list = (n) => app.match(new RegExp(`const ${n} = \\[(.*?)\\]`))[1].replace(/['\s]/g, '').split(',');
  assert.deepEqual(list('TABS'), ['overview', 'summary', 'scorecard', 'commentary', 'stats', 'graphs', 'squads', 'table', 'h2h']); assert.doesNotMatch(app, /PAST_TABS/);
  assert.deepEqual(list('MORE'), ['predict', 'leaderboard', 'chat', 'ask']); for (const t of list('MORE')) assert.ok(body('livePanel').includes(`'${t}'`), t);
  const sections = (route, hasTable) => new Function('S', 'liveNo', 'seriesOf', 'gone', `${app.match(/const TABS = .*/)[0]}\n${app.match(/const EVENT_TABS = .*/)[0]}\n${app.match(/const matchNoNow = .*/)[0]}\n${app.match(/const inLeague = .*/)[0]}\n${app.match(/const tabList = .*/)[0]}\nreturn tabList();`)({ route, m: {}, results: [] }, () => 7, () => ({ hasTable }), () => false);
  for (const league of [true, false]) { const live = sections({ name: 'match' }, league); assert.deepEqual(live, sections({ name: 'result', no: 3 }, league)); assert.equal(live.length, 8); assert.equal(live.at(-1), league ? 'table' : 'h2h'); }
});

test('the voice summary and the written recap are in Summary, not in the scorecard', () => {
  assert.match(body('resultSummary'), /recapPlayer\(r\)/); assert.match(body('resultSummary'), /reportCard\(r\)/); assert.match(body('renderPanel'), /S\.tab === 'summary'\) return resultSummary\(p\)/); assert.equal(app.split('resultSummary(').length, 3);
});

test('the live match is a normal card in its own Live section, not a banner on top of the matches page', () => {
  assert.doesNotMatch(body('homeView'), /liveSlot/);
  assert.match(body('renderHomeBody'), /f === 'all' \|\| f === 'live'\) parts\.push\(subHead\('Live'\), h\('div', \{ id: 'liveSlot' \}\)\)/);
  assert.match(body('renderHomeLive'), /liveCard\(\{ small: true \}\)/);
  assert.doesNotMatch(body('liveCard'), /overStrip/);
});

test('the welcome screen is a headline, one line and Continue: no scoreboard, no feature list', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const welcome = html.slice(html.indexOf('id="welcome"'), html.indexOf('</section>', html.indexOf('id="welcome"')));
  assert.doesNotMatch(welcome, /<li>/);
  assert.match(welcome, /<p class="w-sub">[^<]{20,90}<\/p>/);
  assert.doesNotMatch(welcome, /wLive|LIVE/);
  assert.match(welcome, /id="wGo"/);
});

const src = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url), 'utf8');
test('a selected filter says so: aria states are written as true or false, never empty', () => {
  const el = { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, append() {} };
  const h = new Function('document', `${body('h')}\n} return h;`)({ createElement: () => el, createTextNode: (t) => t });
  h('button', { 'aria-pressed': true, 'aria-expanded': false, hidden: false, disabled: true });
  assert.deepEqual(el.attrs, { 'aria-pressed': 'true', 'aria-expanded': 'false', disabled: '' });
});

test('the opening is the intro film: silent, can be skipped, and never leaves anyone waiting', () => {
  const html = src('index.html'), js = src('app.js'), css = src('shell.css'), film = html.match(/<video[^>]*>/)[0];
  for (const a of ['muted', 'playsinline', 'poster="/intro.webp"', 'data-src="/intro.mp4"']) assert.ok(film.includes(a), a); assert.doesNotMatch(film, / src=/, 'not downloaded on a visit that has seen it');
  assert.match(html, /<button id="bootSkip"[^>]*>Skip<\/button>/); assert.match(js, /'ended', next/); assert.match(js, /film\.play\(\)\.catch\(still\)/); assert.match(js, /prefers-reduced-motion/); assert.match(css, /\.boot\.still \.boot-film/);
  assert.match(src('sw.js'), /\.mp4/); assert.ok(statSync('public/intro.mp4').size < 1.5e6, 'small enough for a phone');
  assert.match(css, /\.welcome\{background:url\(\/welcome\.jpg\)/);
  assert.match(src('index.html'), /rel="preload" href="\/welcome\.jpg" as="image"/);
});

test('the live score comes before the demo note on the matches page', () => {
  const view = body('homeView'); assert.ok(view.indexOf("'homeBody'") < view.indexOf("'sim-note'"));
});

test('the sign-in page does not offer Sign in twice and has no small print under the form', () => {
  assert.match(body('route'), /\$\('#acct'\)\.style\.visibility = r\.name === 'signin'/);
  assert.doesNotMatch(src('app.js'), /privacyNote|signin-note/);
});

test('the password box has an eye button that shows and hides what was typed', () => {
  assert.match(src('index.html'), /id="i-eye"/); assert.match(src('index.html'), /id="i-eye-off"/);
  assert.match(body('passBox'), /class: 'eye', type: 'button', 'aria-label': 'Show password'/); assert.match(body('signInView'), /passBox\(/);
  assert.match(body('passBox'), /input\.type = shown \? 'text' : 'password'/);
});

test('every page wears the match look: red bar, its name in the bar, and a red band behind the first card', () => {
  assert.match(src('index.html'), /<body class="mp">/); assert.match(src('index.html'), /href="\/pages\.css"/);
  assert.match(src('sw.js'), /'\/pages\.css'/);
  assert.match(body('route'), /classList\.toggle\('pg', !onMatch\)/);
  assert.match(src('pages.css'), /body\.pg #main::before\{[^}]*background:var\(--m-red\)/);
});

test('every match, live, finished or upcoming, is drawn by the same score card', () => {
  for (const f of ['liveCard', 'resultCard', 'upcomingCard']) assert.match(body(f), /matchCard\(/, f);
  assert.match(body('miniScore'), /liveCard\(/);
});

test('a new ball leaves Ask, Chat, Squads and Overview alone, but a new match refreshes Squads and Overview', () => {
  const run = (tab, had, now, filled = true) => {
    let drawn = 0; const p = { dataset: { key: had }, firstChild: filled ? {} : null };
    new Function('S', '$', 'liveNo', 'renderPanel', `${app.match(/const STILL = .*/)[0]}\n${body('panelKey')}\n}\n${body('keepChat')}\n}\nkeepChat();`)({ route: { name: 'match' }, tab }, () => p, () => now, () => { drawn++; });
    return drawn;
  };
  for (const t of ['ask', 'chat']) { assert.equal(run(t, t, 8), 0, t); }
  for (const t of ['squads', 'overview']) { assert.equal(run(t, `${t}7`, 7), 0, t); assert.equal(run(t, `${t}7`, 8), 1, `${t} in a new match`); }
  assert.equal(run('summary', 'summary', 7), 1); assert.equal(run('ask', undefined, 7), 1); assert.equal(run('ask', 'ask', 7, false), 1);
});

test('tickets keep their reference, and account keeps details, alerts, text size and log out', () => {
  assert.match(app, /const ticketStub = .*t\.ref/);
  for (const s of ['Your details', "'Name'", "'Email'", "'Phone number'", 'safetyCard()', 'Edit']) assert.ok(body('profileView').includes(s), s);
  for (const s of ['moreCard()', 'appSettings()', '#/profile']) assert.ok(body('accountView').includes(s), s); assert.match(body('appSettings'), /'Logout', null, signOut/);
  for (const s of ["'wk'", "'ms'", "'start'", "'mine'", "'sound'", 'Text size']) assert.ok(body('settingsView').includes(s), s);
});

test('sign in still offers Google, email, phone and a password, and lets people look around first', () => {
  for (const s of ['Continue with Google', 'Continue with email', 'Continue with phone', 'passwordStep', 'Look around first']) assert.ok(body('signInView').includes(s), s);
});

test('h() draws lists however deeply they are nested, and never prints an array as text', () => {
  const doc = { createElement: () => ({ nodeType: 1, kids: [], setAttribute() {}, append(...k) { this.kids.push(...k); } }) };
  const h = new Function('document', `${body('h')}\n}\nreturn h;`)(doc);
  const a = h('i'), b = h('i'), el = h('div', {}, [[a, [b]], null]);
  assert.deepEqual(el.kids, [a, b]);
});

test('a series opened directly waits for the live match before it lists upcoming ones', () => {
  assert.match(body('seriesMatches'), /S\.m \? /); assert.match(body('load'), /'series'/);
});

test('the bottom bar is Matches, News, Play and Account, in that order', () => {
  const html = src('index.html'), bar = html.slice(html.indexOf('class="tabbar"'), html.indexOf('</nav>', html.indexOf('class="tabbar"')));
  assert.deepEqual([...bar.matchAll(/data-nav="(\w+)"/g)].map((m) => m[1]), ['home', 'news', 'play', 'account']);
  assert.match(src('shell.css'), /\.tabbar ul\{display:grid;grid-auto-flow:column;grid-auto-columns:1fr/);
  assert.match(body('route'), /top = \['home', 'news', 'play', 'account'\]/);
  assert.match(body('route'), /account: 'account'/);
});

test('tickets and Ask AI left the bottom bar but can still be opened from Account, signed in or not', () => {
  assert.match(body('moreCard'), /#\/tickets/); assert.match(body('moreCard'), /#\/ask/);
  assert.match(body('accountView'), /moreCard\(\)/);
});

test('Account leads to change password, terms and privacy, and each of them is a real page', () => {
  assert.match(body('safetyCard'), /#\/password/); assert.match(body('safetyCard'), /#\/delete/); assert.match(body('profileView'), /safetyCard\(\)/); assert.match(body('appSettings'), /#\/terms/); assert.match(body('legalView'), /#\/privacy/);
  for (const p of ['password', 'delete', 'terms', 'privacy']) assert.match(body('parseRoute'), new RegExp(`'${p}'`));
  assert.match(body('passwordView'), /\/me\/password/); assert.match(body('passwordView'), /hasPassword/);
});

test('the email and phone number stay hidden on Account until their owner asks to see them', () => {
  assert.match(body('profileView'), /let shown = false/); assert.match(body('accountView'), /maskEmail\(u\.email\)/);
  assert.match(body('profileView'), /shown \? u\.email : maskEmail\(u\.email\)/); assert.match(body('profileView'), /shown \? u\.phone : maskPhone\(u\.phone\)/);
});

test('every icon the pages ask for exists', () => {
  const html = src('index.html'), used = [...app.matchAll(/icon\('([a-z-]+)'\)/g), ...app.matchAll(/row\('([a-z-]+)'/g), ...html.matchAll(/href="#i-([a-z-]+)"/g)].map((m) => m[1]);
  assert.ok(used.length > 10); for (const id of used) assert.ok(html.includes(`id="i-${id}"`), id);
});

test('with no connection every page says so and offers another try, instead of loading for ever', () => {
  assert.match(body('miniScore'), /S\.loadErr/); assert.match(body('playView'), /waiting\(/); assert.match(body('renderHomeBody'), /waiting\(/);
  assert.match(body('mountResult'), /if \(!S\.results \|\| \(S\.resErr[^\n]*errBox\([^\n]*mountResult\(no, S\.tab\)/); assert.match(app, /const waiting = /); assert.match(body('mountResult'), /if \(!S\.results \|\| S\.resErr\) await fetchResults\(\)/);
});

test('password sign-in is always offered, so the admin is not locked out once Google, email or phone sign-in is on', () => {
  const v = body('signInView'); assert.match(v, /choice\('Use a password'[^\n]*step = 'password'/); assert.match(v, /password: passwordStep/); assert.doesNotMatch(v, /no password to remember/);
});

test('a connection that dies silently is noticed: silence, going offline and coming back each start a new one from the last ball', () => {
  const app = readFileSync('public/app.js', 'utf8'); assert.match(app, /since=\$\{S\.lastSeq\}/); assert.match(app, /Date\.now\(\) - heard > 9000\) reconnect\(\)/); assert.match(app, /!S\.content\?\.paused/, 'a paused match is quiet on purpose');
  assert.match(app, /addEventListener\('offline', [^\n]*reconnect\(8000\)/); assert.match(app, /document\.hidden\) \{ away = setTimeout\(/, 'a page nobody looks at stops listening'); assert.match(app, /addEventListener\('online', [^\n]*reconnect\(\)/);
});

test('offline shows the last ball the fan saw: each live ball goes into the copy the service worker answers from', () => {
  const app = readFileSync('public/app.js', 'utf8'), sw = readFileSync('public/sw.js', 'utf8'), name = /DATA = '([^']+)'/.exec(sw)[1];
  assert.ok(app.includes(`caches.open('${name}')`)); assert.match(/function onBall[\s\S]*?\n}/.exec(app)[0], /keepOffline\(\)/);
});
