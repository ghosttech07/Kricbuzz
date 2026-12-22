import test from 'node:test';
import assert from 'node:assert/strict';
import { moderateHeuristic, numbersGrounded, templateCommentary, answerFromFacts, createAi } from '../src/ai.js';

test('moderation blocks abuse including leetspeak, spacing and Hinglish', () => {
  for (const t of ['you are a f*cking idiot bastard', 'm4darch0d', 'f u c k off', 'bhenchod umpire', 'I will kill you', 'sh1t team']) {
    assert.equal(moderateHeuristic(t).blocked, true, t);
  }
});

test('moderation lets normal cricket banter through', () => {
  for (const t of ['What a SIX!!', 'class act from Arjun', 'bowler was terrible today', 'Assam tea break?', 'kill the run rate with dot balls']) {
    assert.equal(moderateHeuristic(t).blocked, false, t);
  }
});

test('numbersGrounded rejects numbers or number-words absent from the facts', () => {
  const facts = { runs: 4, over: 2 };
  assert.equal(numbersGrounded('Four runs, lovely shot', facts), true);
  assert.equal(numbersGrounded('That is 4 runs', facts), true);
  assert.equal(numbersGrounded('That is 6 runs', facts), false);
  assert.equal(numbersGrounded('He has scored fifty', facts), false);
  assert.equal(numbersGrounded('No digits here', facts), true);
});

test('template commentary uses only ball data', () => {
  const ball = { batter: 'Arjun Rao', bowler: 'Kabir Singh', runs: 4, total: 4, extras: 0, extraType: null, wicket: false, legal: true };
  const line = templateCommentary(ball);
  assert.match(line, /Arjun Rao/); assert.match(line, /Kabir Singh/);
  assert.equal(numbersGrounded(line, ball), true);
  const w = templateCommentary({ ...ball, runs: 0, total: 0, wicket: true, wicketType: 'bowled', dismissed: 'Arjun Rao' });
  assert.match(w, /bowled/i);
});

const facts = {
  scope: { innings: 1, battingTeam: 'Coastal Kings' }, score: { runs: 23, wickets: 1, overs: '2.3', runRate: 9.2 }, target: null,
  topBatters: [{ name: 'Arjun Rao', runs: 15, balls: 9, fours: 2, sixes: 1 }], topBowlers: [{ name: 'Neel Rana', wickets: 1, runs: 8, legalBalls: 6 }],
  fours: 2, sixes: 1, extras: { wides: 1, noBalls: 0, total: 1 }, lastBall: null, lastWicket: null, currentOver: { number: 3, runs: 4, balls: 3 }, roster: ['Arjun Rao', 'Neel Rana'],
};

test('answerFromFacts: top scorer answered from data', () => {
  const a = answerFromFacts('Who is the top scorer?', facts);
  assert.match(a, /Arjun Rao/); assert.match(a, /15/);
});

test('answerFromFacts: wickets and score and sixes', () => {
  assert.match(answerFromFacts('how many wickets have fallen', facts), /\b1\b/);
  assert.match(answerFromFacts('what is the score?', facts), /23\/1/);
  assert.match(answerFromFacts('how many sixes', facts), /\b1\b/);
});

test('answerFromFacts refuses what the data cannot answer', () => {
  assert.equal(answerFromFacts('How many runs did Virat Kohli score?', facts), null);
  assert.equal(answerFromFacts('Who will win the match?', facts), null);
  assert.equal(answerFromFacts("What's the weather in Mumbai?", facts), null);
});

test('ask never returns an LLM answer containing ungrounded numbers', async () => {
  const store = { getState: () => ({ innings: 1 }), ballsOfInnings: () => [], allBalls: () => [] };
  const llm = async () => JSON.stringify({ answerable: true, answer: 'Arjun Rao has scored 99 runs' });
  const ai = createAi({ store, llm, factsFor: () => facts });
  const r = await ai.ask('demo', 'tell me something unusual about the batting');
  assert.doesNotMatch(r.answer, /99/);
  assert.equal(r.grounded, false);
});

test('ask accepts a grounded LLM answer for a question no intent matches', async () => {
  const llm = async () => JSON.stringify({ answerable: true, answer: 'Arjun Rao leads with 15 runs including 2 fours.' });
  const ai = createAi({ store: {}, llm, factsFor: () => facts });
  const r = await ai.ask('demo', 'describe the batting display so far');
  assert.match(r.answer, /15/); assert.equal(r.grounded, true);
});

test('moderation blocks directed insults and hate, not cricket criticism', () => {
  for (const t of ['you idiot', 'ur such a moron', 'you are stupid', 'shut up loser', 'what a dumbass umpire', 'go back to your country', 'you people are scum']) {
    assert.equal(moderateHeuristic(t).blocked, true, t);
  }
  for (const t of ['that was a stupid shot', 'the umpire made a bad call', 'idiomatic cricket from Arjun', 'you must watch this over', 'loser of the toss bowls first']) {
    assert.equal(moderateHeuristic(t).blocked, false, t);
  }
});

test('AI commentary that contradicts the ball is rejected', async () => {
  const mk = (line) => { const ai = createAi({ store: {}, llm: async () => JSON.stringify({ lines: [{ id: 1, text: line }] }), factsFor: () => ({}) }); return { upgradeCommentary: async (b) => (await ai.upgradeOver([b]))[0]?.text ?? null }; };
  const ball = (o) => ({ batter: 'Arjun Rao', bowler: 'Ken Hill', runs: 0, extras: 0, extraType: null, wicket: false, wicketType: null, dismissed: null, ...o });
  assert.equal(await mk('Arjun Rao nudges a single into the boundary.').upgradeCommentary(ball({ runs: 1 })), null);
  assert.equal(await mk('Ken Hill gets the wicket of Arjun Rao!').upgradeCommentary(ball({ runs: 0 })), null);
  assert.equal(await mk('Arjun Rao crunches a six off Ken Hill.').upgradeCommentary(ball({ runs: 4 })), null);
  assert.equal(await mk('Arjun Rao nudges a single off Ken Hill.').upgradeCommentary(ball({ runs: 1 })), 'Arjun Rao nudges a single off Ken Hill.');
  assert.equal(await mk('Arjun Rao drives to the boundary for four off Ken Hill.').upgradeCommentary(ball({ runs: 4 })), 'Arjun Rao drives to the boundary for four off Ken Hill.');
});

const richer = { ...facts, scope: { innings: 2, battingTeam: 'Coastal Kings', bowlingTeam: 'Harbour Hawks', current: true }, target: 41, need: 18, ballsLeft: 12,
  lastBall: { over: 3, ball: 3, batter: 'Arjun Rao', bowler: 'Neel Rana', total: 1, wicket: false }, atCrease: { striker: 'Arjun Rao', nonStriker: 'Kabir Singh' }, roster: ['Arjun Rao', 'Neel Rana', 'Kabir Singh'], teams: ['Coastal Kings', 'Harbour Hawks'] };

test('answerFromFacts understands varied phrasings', () => {
  const cases = [
    ['Who is the best batsman so far?', /Arjun Rao/], ['highest scorer', /Arjun Rao/], ['who has hit the most runs?', /Arjun Rao/],
    ['Who is bowling right now?', /Neel Rana/], ['who bowled the last ball', /Neel Rana/],
    ['Which team is batting?', /Coastal Kings/], ['which team is bowling', /Harbour Hawks/],
    ['What is the required run rate?', /18.*12|9\.00|required/i], ['how many balls are left', /\b12\b/], ['How many runs are needed to win?', /\b18\b/],
    ['what is the current run rate', /9\.2/], ['how many boundaries have been hit', /2 fours/], ['Which bowler has taken the most wickets?', /Neel Rana/],
    ['how many overs have been bowled', /2\.3/], ['Whats the score right now', /23\/1/], ['who is on strike', /Arjun Rao/],
    ['how many extras', /\b1\b/], ['tell me about the last delivery', /Neel Rana/], ['runs in the current over', /\b4\b/],
  ];
  for (const [q, re] of cases) { const a = answerFromFacts(q, richer); assert.ok(a, `no answer: ${q}`); assert.match(a, re, q); }
});

test('answerFromFacts still refuses unknowable things', () => {
  for (const q of ['How many dot balls were bowled?', 'Who is the man of the match?', 'What is the pitch like?', 'How many runs did Kohli score?', 'Who will win?']) {
    assert.equal(answerFromFacts(q, richer), null, q);
  }
});

test('answers say innings 1 or 2, not the global innings counter', () => {
  const f = { ...richer, scope: { ...richer.scope, innings: 154, inningsNo: 2 } };
  assert.match(answerFromFacts('Who is the top scorer?', f), /innings 2\b/);
  assert.doesNotMatch(answerFromFacts('how many extras', f), /154/);
});

test('an over of commentary: each line is checked against its own ball, and a bad one is dropped alone', async () => {
  const b = (o) => ({ batter: 'Arjun Rao', bowler: 'Ken Hill', runs: 0, extras: 0, extraType: null, wicket: false, wicketType: null, dismissed: null, ...o });
  const lines = [{ id: 1, text: 'Arjun Rao nudges a single off Ken Hill.' }, { id: 2, text: 'Arjun Rao smashes a six!' }, { id: 9, text: 'No such ball.' }];
  const ai = createAi({ store: {}, llm: async () => JSON.stringify({ lines }), factsFor: () => ({}) });
  assert.deepEqual(await ai.upgradeOver([b({ seq: 41, runs: 1 }), b({ seq: 42 }), b({ seq: 43 })]), [{ seq: 41, text: 'Arjun Rao nudges a single off Ken Hill.' }]);
  const down = createAi({ store: {}, llm: async () => { throw new Error('429'); }, factsFor: () => ({}) });
  assert.deepEqual(await down.upgradeOver([b({ seq: 1 })]), []);
});

test('an open question still gets a true answer when the model is down, and an unanswerable one is still refused', async () => {
  const f = { scope: { innings: 2, inningsNo: 2, battingTeam: 'India', bowlingTeam: 'Australia', current: true }, score: { runs: 25, wickets: 1, overs: '2.1', runRate: 11.54 }, target: 55, need: 30, ballsLeft: 17,
    topBatters: [{ name: 'Samar Mehra', runs: 14, balls: 6, fours: 2, sixes: 0 }], topBowlers: [{ name: 'Beau Whitlock', wickets: 1, runs: 8, legalBalls: 6 }], fours: 2, sixes: 0, extras: { wides: 0, noBalls: 0, total: 0 }, roster: ['Samar Mehra', 'Beau Whitlock'], teams: ['India', 'Australia'] };
  const ai = createAi({ store: {}, llm: async () => { throw new Error('timeout'); }, factsFor: () => f });
  for (const q of ['Summarise how the innings has gone.', 'Which side has the upper hand right now?', 'How is India doing?']) {
    const r = await ai.ask('demo', q);
    assert.equal(r.source, 'data', q); assert.match(r.answer, /25\/1/); assert.match(r.answer, /30 more/); assert.match(r.answer, /Samar Mehra/);
  }
  for (const q of ['How has Virat Kohli been doing?', 'Give me a weather update', 'What happened in the 2011 World Cup final?']) assert.equal((await ai.ask('demo', q)).source, 'refusal', q);
});
