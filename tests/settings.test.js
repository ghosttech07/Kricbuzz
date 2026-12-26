import { clientCode } from './client.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CODES, wordsIn } from '../public/lang.js';

const src = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url), 'utf8'), app = clientCode, css = src('night.css');
const body = (n) => app.slice(app.indexOf(`function ${n}(`), app.indexOf('\n}\n', app.indexOf(`function ${n}(`)));
const SCRIPT = { hi: /\p{Script=Devanagari}/u, te: /\p{Script=Telugu}/u, ta: /\p{Script=Tamil}/u, kn: /\p{Script=Kannada}/u };

test('every phrase is there in all four languages, each in its own letters, and none twice', () => {
  const en = [...wordsIn('en').keys()]; assert.ok(en.length > 100);
  assert.equal(src('lang.js').match(/^ {2}\['/gm).length, en.length, 'a phrase is listed twice');
  for (const code of CODES.slice(1)) { const w = wordsIn(code); for (const p of en) assert.match(w.get(p) ?? '', SCRIPT[code], `${code}: ${p}`); for (const other of CODES.slice(1)) if (other !== code) for (const p of en) assert.doesNotMatch(w.get(p), SCRIPT[other], `${code} mixes ${other}: ${p}`); }
});

test('every row of the Account menu and every settings heading is translated', () => {
  const w = wordsIn('hi'); const said = [...`${body('moreCard')}${body('appSettings')}`.matchAll(/row\('[a-z]+', '([^']+)'/g)].map((m) => m[1]); assert.equal(said.length, 13);
  for (const t of [...said, 'Matches', 'News', 'Play', 'Account']) assert.ok(w.has(t), t);
});

test('what a person wrote is never run through the word list', () => {
  assert.match(app, /h\('p', \{\}, document\.createTextNode\(m\.text\)\)/); assert.match(body('accountView'), /createTextNode\(u\.name\)/);
});

test('the Account menu has the rows that were asked for, in that order, and leaves out the rest', () => {
  const rows = [...`${body('moreCard')}${body('appSettings')}`.matchAll(/row\('[a-z]+', '([^']+)', null, ('#[^']*'|signOut)/g)].map((m) => m[1]);
  assert.deepEqual(rows, ['Rankings', 'Fixtures', 'All Series', 'Following', 'Tickets', 'Ask AI', 'Match Settings', 'App Theme', 'Notification Settings', 'Languages', 'Report a Problem', 'Terms & Privacy Policy', 'Logout']);
  assert.doesNotMatch(app, /Partner with us|Video Autoplay|Go premium/i); assert.match(body('appSettings'), /APP_VERSION/);
  assert.equal(app.match(/APP_VERSION = '([^']+)'/)[1], JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
});

test('the look is light unless someone picks dark, and dark is one stylesheet that only works when picked', () => {
  assert.match(app, /theme: 'light'/); assert.match(body('applyPrefs'), /data-night/);
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map((r) => r.split('{')[0].trim()).filter((r) => r && !r.startsWith('@')); assert.ok(rules.length > 5); for (const r of rules) assert.ok(r.includes('[data-night]'), r);
  const html = src('index.html'); assert.ok(html.indexOf('/night.css') > html.indexOf('/pages.css'));
});
