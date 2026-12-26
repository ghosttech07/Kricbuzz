import { clientCode } from './client.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = clientCode;

test('the app is silent unless the fan turns sound on', () => {
  assert.match(app, /const PREFS = \{[^}]*\bsound: false\b/);
  assert.match(app, /if \(P\.sound && /);
  assert.doesNotMatch(app, /\bP\.fx\b/, 'the old setting, saved as on, must no longer switch sound on');
});

test('an alert makes no sound while the app is on the screen', () => {
  assert.match(app, /const o = \{ body, tag, silent: !document\.hidden \}/);
});
