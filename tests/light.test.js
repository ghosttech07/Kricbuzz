import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');

test('the app is always light: no dark theme to switch to', () => {
  const html = read('index.html'), app = read('app.js'), manifest = JSON.parse(read('manifest.webmanifest'));
  assert.match(html, /<html[^>]*data-theme="light"/);
  assert.doesNotMatch(html, /id="theme"|id="i-moon"/);
  assert.doesNotMatch(app, /prefs\.theme|'Theme'|paintTheme/);
  assert.match(html, /<meta name="theme-color" content="#f3f4f9">/);
  assert.equal(manifest.background_color, '#f3f4f9');
  assert.equal(manifest.theme_color, '#f3f4f9');
  // the page itself, seen below short screens, must be light too
  assert.match(read('shell.css'), /html\[data-theme=light\]\{background:#f3f4f9\}/);
});
