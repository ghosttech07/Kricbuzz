import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createStories, buildStory, mergeStory } from '../src/story.js';
import { numbersGrounded } from '../src/ai.js';
import { createApp } from '../src/app.js';
import { picture, face } from '../public/pictures.js';
let ctx, base, stories = [];
before(async () => {
  ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 5, oversPerInnings: 5, secret: 's', llm: null, voice: null }); await ctx.listen(0); base = `http://127.0.0.1:${ctx.server.address().port}/api/matches/demo`;
  const adm = await fetch(base.replace('/matches/demo', '/auth/login'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'admin@krikbuzz.live', password: 'Admin@12345' }) }).then((x) => x.json());
  for (let i = 0; i < 16; i++) await fetch(`${base}/simulate`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${adm.token}` }, body: JSON.stringify({ balls: 60 }) });
  for (let n = 1; n <= 12; n++) { const r = await fetch(`${base}/events/${n}/recap`); assert.equal(r.status, 200); stories.push(await r.json()); }
});
after(() => ctx.close());

test('a recap has a headline, a summary, both innings newest first, the target and the toss', () => {
  for (const s of stories) {
    assert.ok(s.headline && s.text.length > 120); assert.equal(s.source, 'built-in'); assert.deepEqual(s.innings.map((i) => i.no), [2, 1]);
    const [two, one] = s.innings, kinds = (i) => i.moments.map((m) => m.kind);
    assert.deepEqual(kinds(two).slice(0, 2), ['player', 'result']); assert.equal(kinds(two).at(-1), 'target'); assert.equal(kinds(one)[0], 'total'); assert.equal(kinds(one).at(-1), 'toss');
    assert.equal(s.pictures.length, 3); assert.equal(two.won, s.result.winner === two.team.name);
    const titles = s.innings.flatMap((i) => i.moments.map((m) => m.title)); assert.equal(new Set(titles).size, titles.length, titles.join('|'));
    assert.ok(!/undefined|NaN|null|\b1 (runs|balls|wickets|fours|sixes)\b/.test(JSON.stringify([s.headline, s.text, titles, s.innings.flatMap((i) => i.moments.map((m) => m.text))])), s.text);
  }
});

test('every wicket card in a recap matches the scorecard', async () => {
  let seen = 0;
  for (const [k, s] of stories.entries()) for (const i of s.innings) {
    const c = await (await fetch(`${base}/events/${k + 1}/scorecard?innings=${i.no}`)).json().catch(() => null);
    for (const m of i.moments.filter((x) => x.card?.type === 'out')) { seen++; assert.match(m.text, new RegExp(m.card.name)); assert.ok(m.card.wicket <= i.wickets); assert.ok(m.card.runs <= i.runs); if (c?.batting) assert.equal(c.batting.find((b) => b.name === m.card.name).runs, m.card.runs); }
  }
  assert.ok(seen > 4);
});

test('AI wording is used piece by piece, and any piece with a new number, name or claim is dropped', () => {
  const s = stories[0], all = [s.text, ...s.innings.flatMap((i) => i.moments.map((m) => m.text))], good = all.map((x) => x && `Then it happened. ${x}`); let m = mergeStory(s, good);
  assert.equal(m.source, 'ai'); assert.ok(m.text.startsWith('Then it happened.')); assert.deepEqual(m.innings[0].moments[1].card, s.innings[0].moments[1].card); assert.equal(m.innings[0].moments[1].title, s.innings[0].moments[1].title);
  const bad = [...good]; bad[1] += ' He made 999.'; bad[2] += ' It was a club record.'; m = mergeStory(s, bad);
  assert.equal(m.innings[0].moments[0].text, s.innings[0].moments[0].text); assert.equal(m.innings[0].moments[1].text, s.innings[0].moments[1].text); assert.equal(m.innings[1].moments[0].text, good[1 + s.innings[0].moments.length]);
  const win = stories.find((x) => x.result.winner), lose = win.innings.map((i) => i.team.name).find((x) => x !== win.result.winner);
  for (const wrong of [`${lose} beat ${win.result.winner} in the end. ${win.text}`, `${win.result.winner} drew with ${lose}. ${win.text}`, `${win.result.winner} lost to ${lose}. ${win.text}`]) assert.equal(mergeStory(win, [wrong]).source, 'built-in', wrong.slice(0, 60));
  for (const junk of [null, [], [`${s.text} Virat Kohli watched.`], [`${s.text} He made 999.`], all]) assert.equal(mergeStory(s, junk).source, 'built-in', 'the report itself must be reworded and correct');
});

test('a slow AI does not hold up the reader: the built-in recap comes at once and the AI one is there next time', async () => {
  const meta = new Map(), store = { getMeta: (k) => meta.get(k) ?? null, setMeta: (k, v) => meta.set(k, v) }, s = stories[1]; let calls = 0, finish;
  const st = createStories({ store, build: () => s, waitMs: 20, llm: async ({ user }) => { calls++; await new Promise((r) => { finish = r; }); return user.replace(/^(\d+)\. /gm, '$1. So close. '); } });
  assert.equal((await st('demo', 2)).source, 'built-in'); assert.equal((await st('demo', 2)).source, 'built-in'); finish(); await new Promise((r) => setTimeout(r, 30));
  assert.equal((await st('demo', 2)).source, 'ai'); assert.equal(calls, 1);
  const down = createStories({ store: { getMeta: () => null, setMeta() { throw new Error('never'); } }, build: () => s, llm: async () => { calls++; throw new Error('429'); } }); await down('demo', 2); await down('demo', 2); assert.equal(calls, 2, 'a failed AI is not asked again straight away');
});

test('no recap before the match has ended', async () => { assert.equal((await fetch(`${base}/events/9999/recap`)).status, 404); });

test('pictures are drawn in the team colours, the same way each time, and hold no text from the match', () => {
  for (const s of stories.slice(0, 4)) for (const p of s.pictures) { const svg = picture(p); assert.match(svg, /^<svg[^>]+aria-hidden="true"/); assert.ok(svg.includes(p.colors[0])); assert.ok(!/NaN|undefined|<script/.test(svg)); assert.equal(svg, picture(p)); }
  assert.notEqual(face('Riya Rawat', ['#1a5fb4', '#ff9933'], true), face('Dev Shah', ['#1a5fb4', '#ff9933'], false)); assert.ok(!face('<b>', ['"><script>', 'x']).includes('<script'));
});
