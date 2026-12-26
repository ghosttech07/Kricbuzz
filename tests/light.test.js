import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');

test('the app opens light, and dark is only there for those who pick it in App Theme', () => {
  const html = read('index.html'), app = read('app.js'), manifest = JSON.parse(read('manifest.webmanifest'));
  assert.match(html, /<html[^>]*data-theme="light"/);
  assert.doesNotMatch(html, /id="theme"|id="i-moon"/);
  assert.match(app, /PREFS = \{[^}]*theme: 'light'/); assert.doesNotMatch(html, /data-night/);
  assert.match(html, /<meta name="theme-color" content="#f3f4f9">/);
  assert.equal(manifest.background_color, '#f3f4f9');
  assert.equal(manifest.theme_color, '#f3f4f9');
  // the page itself, seen below short screens, must be light too
  assert.match(read('shell.css'), /html\[data-theme=light\]\{background:#f3f4f9\}/);
});

test('the stadium photo is shown in its own colours, with no wash over it', () => {
  const css = read('shell.css');
  assert.match(css, /^\.welcome\{background:url\(\/welcome\.jpg\) center top\/cover no-repeat #f3f4f9\}/m);
});
