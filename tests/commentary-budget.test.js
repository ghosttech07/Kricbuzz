import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createApp } from '../src/app.js';
import { createCommentator } from '../src/commentator.js';
import { Simulator } from '../src/simulator.js';
import { Store } from '../src/store.js';
import { mulberry32 } from '../src/game.js';

const fresh = () => { const store = new Store(':memory:'); store.ensureMatch('demo', 'Krikbuzz Live demo match'); return store; };
const until = async (ok, what) => { for (let i = 0; i < 300; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 10)); } assert.fail(`timed out: ${what}`); };
const said = (row) => { const [id, batter, bowler, what] = row.split('|'); return [id, `Fresh words: ${bowler} to ${batter}, ${what}.`]; };
const model = (calls = []) => Object.assign(async ({ system, user }) => { if (!/"lines"/.test(system)) return 'x'; calls.push(user); return JSON.stringify({ lines: Object.fromEntries(user.split('\n').map(said)) }); }, { calls });

test('looking ahead shows the balls that will really be bowled, up to the end of the match, and changes nothing', () => {
  const mk = () => new Simulator({ store: fresh(), rng: mulberry32(5), owner: 'a', oversLimit: 2 }), a = mk(), b = mk(), key = (x) => [x.seq, x.batter, x.bowler, x.runs, x.extraType, x.wicketType].join();
  a.bowl(); b.bowl(); const seen = a.ahead(); a.ahead();
  assert.deepEqual(seen.map((_, i) => key((i % 2 ? a : a).bowl().ball)), seen.map(key)); seen.forEach(() => b.bowl());
  assert.equal(a.store.getState('demo').innings, 3, 'it stops where the match ends'); assert.deepEqual(a.store.ballsSince('demo', 0).map(key), b.store.ballsSince('demo', 0).map(key));
});

test('while someone watches, every ball of the match gets a line the AI wrote from that ball, for one request a match', async () => {
  const llm = model(), ctx = await createApp({ dbPath: ':memory:', autosim: false, secret: 's', redisUrl: null, llm, oversPerInnings: 2 });
  await ctx.listen(0); const base = `127.0.0.1:${ctx.server.address().port}`, late = [];
  try {
    for (let i = 0; i < 4; i++) ctx.sim.bowl(); await new Promise((r) => setTimeout(r, 50)); assert.equal(llm.calls.length, 0, 'nobody is watching');
    const ws = new WebSocket(`ws://${base}/ws?matchId=demo`); ws.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'commentary') late.push(m.seq); }); await new Promise((r) => ws.on('message', r));
    ctx.sim.bowl(); const balls = () => ctx.store.ballsSince('demo', 0);
    await until(() => balls().every((b) => b.commentary.startsWith('Fresh words')), 'balls already bowled'); assert.equal(llm.calls.length, 1); await until(() => late.length === 5, 'the open page hears about them');
    assert.doesNotMatch(late.join(), /\b[6-9]\b/, 'nothing is said about a ball that has not been bowled');
    while (ctx.store.getState('demo').innings <= 2) { const { ball } = ctx.sim.bowl(); assert.match(ball.commentary, /^Fresh words/); assert.ok(ball.commentary.includes(ball.batter) && ball.commentary.includes(ball.bowler)); }
    assert.equal(llm.calls.length, 1, 'one request for the whole match'); await until(() => llm.calls.length === 2, 'the next match is written before its first ball'); await new Promise((r) => setTimeout(r, 30));
    assert.match(ctx.sim.bowl().ball.commentary, /^Fresh words/); ws.terminate();
  } finally { await ctx.close(); }
});

test('with the limits used up the written lines stand in, it is not asked every ball, and fresh lines return by themselves', async () => {
  let t = 0, up = false, asked = 0; const store = fresh(), good = model(), sent = [];
  const sim = new Simulator({ store, rng: mulberry32(3), owner: 'a', oversLimit: 2 });
  const c = createCommentator({ store, sim, write: async (balls) => { asked++; return up ? balls.map((b) => ({ seq: b.seq, text: `Fresh words: ${b.batter}.` })) : []; }, watchers: () => 1, send: (m) => sent.push(m), now: () => t });
  for (let i = 0; i < 5; i++) { assert.ok(sim.bowl().ball.commentary.length > 5); await c.step(); } assert.equal(asked, 1);
  t = 61_000; up = true; await c.step(); assert.equal(asked, 2); assert.equal(sent.length, 5); assert.ok(store.ballsSince('demo', 0).every((b) => b.commentary.startsWith('Fresh'))); assert.match(sim.bowl().ball.commentary, /^Fresh/);
});

test('a line is used only if the ball is the one it was written for', async () => {
  const store = fresh(), sim = new Simulator({ store, rng: mulberry32(3), owner: 'a', oversLimit: 2 });
  const c = createCommentator({ store, sim, write: async (balls) => balls.map((b) => ({ seq: b.seq, text: `Fresh words: ${b.batter}.` })), watchers: () => 1, send: () => {} });
  sim.bowl(); await c.step(); sim.rng = mulberry32(99); let wrong = 0;
  for (let i = 0; i < 12; i++) { const { ball } = sim.bowl(); if (ball.commentary.startsWith('Fresh') && !ball.commentary.includes(ball.batter)) wrong++; } assert.equal(wrong, 0);
});

test('fresh commentary stops at its daily share, so Ask and the chat check keep some, and starts again next day', async () => {
  let t = 0, asked = 0; const store = fresh(), sim = new Simulator({ store, rng: mulberry32(3), owner: 'a', oversLimit: 1 });
  const c = createCommentator({ store, sim, perDay: 2, write: async (balls) => { asked++; return balls.map((b) => ({ seq: b.seq, text: `Fresh words: ${b.batter}.` })); }, watchers: () => 1, send: () => {}, now: () => t });
  const matches = async (n) => { const end = store.getState('demo').innings + n * 2; while (store.getState('demo').innings < end) { sim.bowl(); t += 2500; await c.step(); } };
  await matches(5); assert.equal(asked, 2); t += 86_400_000; await matches(3); assert.equal(asked, 4);
});
