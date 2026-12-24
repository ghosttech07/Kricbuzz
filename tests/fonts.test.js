import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../src/app.js';

test('the font comes from this site: no page, style or rule names Google Fonts', async () => {
  const ctx = await createApp({ dbPath: ':memory:', autosim: false, secret: 's', redisUrl: null, llm: null }); await ctx.listen(0); const at = `http://127.0.0.1:${ctx.server.address().port}`;
  try {
    for (const p of ['/', '/admin']) { const r = await fetch(at + p), html = await r.text(); assert.doesNotMatch(html + r.headers.get('content-security-policy'), /fonts\.(googleapis|gstatic)/); assert.match(html, /href="\/fonts\.css"/); }
    const css = await (await fetch(`${at}/fonts.css`)).text(), files = [...css.matchAll(/url\((\/fonts\/[^)]+)\)/g)].map((m) => m[1]); assert.equal(files.length, 4); assert.match(css, /font-weight: ?400 800/);
    for (const f of files) { const r = await fetch(at + f); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'font/woff2'); assert.match(r.headers.get('cache-control'), /immutable/); assert.equal(Buffer.from(await r.arrayBuffer()).subarray(0, 4).toString(), 'wOF2'); }
    assert.equal((await fetch(`${at}/fonts/OFL.txt`)).status, 200); const sw = readFileSync('public/sw.js', 'utf8'); assert.ok(sw.includes("'/fonts.css'") && sw.includes("'/fonts/jakarta-latin.woff2'"), 'kept for offline use');
  } finally { await ctx.close(); }
});
