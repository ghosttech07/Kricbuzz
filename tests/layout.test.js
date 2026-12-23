import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const body = (name) => app.slice(app.indexOf(`function ${name}(`), app.indexOf('\n}\n', app.indexOf(`function ${name}(`)));

test('the live tab leads with the over and the players, with analysis below them', () => {
  const live = body('livePanel'), at = ['overCard(', "th('Batter'", "th('Bowler'", 'insightCards(', 'chartCards('].map((s) => live.indexOf(s));
  assert.ok(at.every((i) => i >= 0), `missing: ${at}`);
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
});

test('the home live card shows the current over without opening the match', () => {
  assert.match(body('liveCard'), /overStrip\(\)/);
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

test('the opening is one picture: the splash and the welcome screen share the stadium photo', () => {
  assert.match(src('shell.css'), /\.boot\{background:url\(\/welcome\.jpg\)/);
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
  assert.match(body('signInView'), /class: 'eye', type: 'button', 'aria-label': 'Show password'/);
  assert.match(body('signInView'), /pass\.type = shown \? 'text' : 'password'/);
});
