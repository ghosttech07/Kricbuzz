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

test('the welcome screen shows the live score and one line about the app, with no feature list', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const welcome = html.slice(html.indexOf('id="welcome"'), html.indexOf('</section>', html.indexOf('id="welcome"')));
  assert.doesNotMatch(welcome, /<li>/);
  assert.match(welcome, /<p class="w-sub">[^<]{20,90}<\/p>/);
  assert.ok(welcome.indexOf('id="wLive"') < welcome.indexOf('id="wGo"'));
  assert.match(body('paintWelcome'), /liveTeams\(/);
});
