import test from 'node:test';
import assert from 'node:assert/strict';
import { moderateHeuristic, answerFromFacts, buildFacts, createAi } from '../src/ai.js';
import { makeLlm } from '../src/llm.js';
import { createApp } from '../src/app.js';

test('threats, hate, sexual messages and Indian-language abuse are blocked without any AI', () => {
  for (const t of ['I will find you and hurt you', "I'm going to kill your family", 'teri maa ki', 'lanja kodaka', 'otha punda', 'thevidiya paiya', 'bc mc umpire', 'women should not play, they belong in the kitchen', 'send nudes baby', 'चूतिया है तू', 'मादरचोद', 'నువ్వు లంజ కొడుకు', 'புண்டை', 'ಸೂಳೆ ಮಗ', 'kutte ka pilla', 'L A N J A']) assert.equal(moderateHeuristic(t).blocked, true, t);
});
test('ordinary fan talk is not blocked', () => {
  for (const t of ['What a shot!', 'Kohli is killing it tonight', 'We will beat you tomorrow', 'I will find you a better bowler', 'maa ki kasam what a six', 'Women in blue were brilliant', 'She works in the kitchen at the stadium', 'MC for the toss please', 'इंग्लंड हारणार', 'क्या शॉट है', 'చాలా బాగుంది', 'Assam fans here?', 'Cook has a great cut shot', 'He is out for a duck', 'Terrible bowling from Pakistan today', 'Punda-free zone'].slice(0, 15)) assert.equal(moderateHeuristic(t).blocked, false, t);
});

test('Ask answers dot balls, strike rate, the partnership and hundreds from the recorded balls', async () => {
  const ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 5, secret: 's', redisUrl: null, llm: null, voice: null });
  try {
    for (let i = 0; i < 20; i++) ctx.sim.bowl(); const balls = ctx.store.ballsOfInnings('demo', 1), f = buildFacts(ctx.store, 'demo'), ask = (q) => answerFromFacts(q, f), top = f.topBatters[0];
    assert.match(ask('how many dot balls?'), new RegExp(`^${balls.filter((b) => b.total === 0).length} dot balls?`));
    assert.match(ask('strike rate of the top scorer'), new RegExp(`${top.name}.*${(Math.round(top.runs / top.balls * 1000) / 10).toFixed(1)}`));
    const since = balls.slice(balls.findLastIndex((b) => b.wicket) + 1); assert.match(ask('what is the partnership?'), new RegExp(`${since.reduce((n, b) => n + b.total, 0)} runs?`));
    assert.match(ask('Who scored a hundred?'), /^Nobody has scored a hundred/); assert.match(ask('any fifty yet?'), /^Nobody has scored a fifty/);
    assert.equal(ask('What is the strike rate of Virat Kohli?'), null);
  } finally { await ctx.close(); }
});

test('the chat check asks the safety model first, and nothing else uses it', async () => {
  const used = [], f = async (_u, init) => { used.push(JSON.parse(init.body).model); return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"abusive":true}' } }] }) }; };
  const llm = makeLlm({ GROQ_API_KEY: 'a' }, f), ai = createAi({ store: {}, llm }); assert.equal((await ai.moderate('hmm')).blocked, true); await llm({ system: 's', user: 'u' });
  assert.deepEqual(used, ['openai/gpt-oss-safeguard-20b', 'openai/gpt-oss-20b']);
});
