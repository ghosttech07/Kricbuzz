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
