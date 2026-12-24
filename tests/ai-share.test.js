import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createApp } from '../src/app.js';
import { createCommentator } from '../src/commentator.js';
import { makeLlm, dailyShares } from '../src/llm.js';
import { Simulator } from '../src/simulator.js';
import { Store } from '../src/store.js';
import { mulberry32 } from '../src/game.js';

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const one = (f) => ({ summary: `${f.scope.battingTeam} made ${f.score.runs}, in fresh words.`, highlights: ['A lively start.', 'A fine middle.', 'A strong end.'] });
/** Answers innings summaries, one or two at a time, and counts what each job asked for. */
const model = () => { const n = { summary: 0, other: 0 }; return Object.assign(async ({ system, user }) => { if (!/highlights/.test(system)) { n.other++; return JSON.stringify({ answerable: true, answer: 'They look settled.', abusive: false }); } n.summary++; const f = JSON.parse(user); return JSON.stringify(f.a ? { a: one(f.a), b: one(f.b) } : one(f)); }, { n }); };
const open = async (o = {}) => { const llm = model(), ctx = await createApp({ dbPath: ':memory:', autosim: false, secret: 's', redisUrl: null, voice: null, llm, oversPerInnings: 1, ...o }); await ctx.listen(0); return { llm, ctx, at: `127.0.0.1:${ctx.server.address().port}` }; };
const innings = (ctx, n) => { const end = ctx.store.getState('demo').innings + n; while (ctx.store.getState('demo').innings < end) ctx.sim.bowl(); };

test('innings summaries use the AI only while someone is watching, and one request writes both innings of a match', async () => {
  const { llm, ctx, at } = await open();
  try {
    innings(ctx, 4); await pause(40); assert.equal(llm.n.summary, 0, 'nobody is watching'); assert.equal(ctx.store.getSummary('demo', 4).highlights.length, 3);
    const ws = new WebSocket(`ws://${at}/ws?matchId=demo`); await new Promise((r) => ws.on('message', r));
    ctx.sim.bowl(); await pause(40); assert.equal(ctx.store.getSummary('demo', 4).source, 'llm', 'the first visitor gets the last innings freshly written'); const before = llm.n.summary;
    innings(ctx, 1); await pause(40); innings(ctx, 1); await pause(40);
    for (const n of [5, 6]) { const s = ctx.store.getSummary('demo', n); assert.equal(s.source, 'llm'); assert.ok(s.summary.includes(`made ${s.total},`), 'about its own innings'); }
    assert.equal(llm.n.summary - before, 1); ws.terminate();
  } finally { await ctx.close(); }
});

test('visitors cannot use up the AI the live commentary needs', async () => {
  const { llm, ctx, at } = await open({ aiShares: { ask: 3, report: 2 } });
  try {
    innings(ctx, 20); const q = async (i) => (await (await fetch(`http://${at}/api/matches/demo/ask`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: i }) })).json()).answer;
    for (let i = 0; i < 8; i++) assert.ok(await q(`why is the mood like this, part ${'abcdefgh'[i]}`)); assert.equal(llm.n.other, 3);
    assert.match(await q('Who is the top scorer?'), /top scorer|nobody|no balls/i, 'answers from the balls never need it');
    llm.n.other = 0; for (let no = 1; no <= 6; no++) assert.equal((await fetch(`http://${at}/api/matches/demo/events/${no}/summary?lang=en`)).status, 200); assert.equal(llm.n.other, 2);
  } finally { await ctx.close(); }
});

test('a share is counted by the day', () => {
  let t = 0; const may = dailyShares({ ask: 2 }, () => t); assert.deepEqual([may('ask'), may('ask'), may('ask'), may('free')], [true, true, false, true]); t = 86_400_000; assert.equal(may('ask'), true);
});

test('a few refused lines are not worth another request; many are, once', async () => {
  const run = async (miss) => {
    let asked = 0; const store = new Store(':memory:'); store.ensureMatch('demo', 'x'); const sim = new Simulator({ store, rng: mulberry32(3), owner: 'a', oversLimit: 5 });
    const c = createCommentator({ store, sim, watchers: () => 1, send: () => {}, write: async (balls) => { asked++; return balls.slice(miss).map((b) => ({ seq: b.seq, text: `Fresh words: ${b.batter}.` })); } });
    for (let i = 0; i < 30; i++) { sim.bowl(); await c.step(); } return asked;
  };
  assert.equal(await run(2), 1); assert.equal(await run(20), 2);
});

test('the extra backup company is asked for a free model, so it can never cost money', async () => {
  let model; const llm = makeLlm({ OPENROUTER_API_KEY: 'k' }, async (_u, o) => { model = JSON.parse(o.body).model; return { ok: true, json: async () => ({ choices: [{ message: { content: 'ok' } }] }) }; });
  await llm({ system: 's', user: 'u' }); assert.match(model, /^openrouter\/free$|:free$/);
});
