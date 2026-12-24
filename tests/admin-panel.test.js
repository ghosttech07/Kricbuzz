import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createApp } from '../src/app.js';
import { makeLlm } from '../src/llm.js';
import { createCommentaryBatcher } from '../src/ai.js';

let ctx, base, admin, fan;
const call = async (path, { method = 'GET', token, body } = {}) => { const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-admin-panel': '1', ...(token === 'panel' ? { cookie: admin } : token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) }); return { status: r.status, text: await r.clone().text(), body: await r.json().catch(() => null) }; };
before(async () => {
  ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 1, secret: 's', redisUrl: null, llm: null, voice: null, adminEmail: 'boss@x.dev', adminPassword: 'Admin@12345' }); await ctx.listen(0); base = `http://127.0.0.1:${ctx.server.address().port}`;
  admin = (await fetch(`${base}/api/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'boss@x.dev', password: 'Admin@12345' }) })).headers.get('set-cookie').split(';')[0];
  fan = (await call('/api/auth/signup', { method: 'POST', body: { email: 'private.person@x.dev', password: 'password123', name: 'Asha' } })).body.token;
});
after(() => ctx.close());

test('an admin can remove a chat message, and it leaves every open screen', async () => {
  const { body: { message } } = await call('/api/matches/demo/chat', { method: 'POST', token: fan, body: { text: 'hello all' } });
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?matchId=demo&since=0`); await new Promise((r) => ws.on('open', r)); await new Promise((r) => setTimeout(r, 100));
  const gone = new Promise((r) => ws.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'chat_removed') r(m.id); }));
  assert.equal((await call(`/api/admin/chat/${message.id}`, { method: 'DELETE', token: 'panel' })).status, 200); assert.equal(await gone, message.id); ws.terminate();
  assert.equal((await call('/api/matches/demo/chat')).body.messages.length, 0);
  assert.equal((await call(`/api/admin/chat/${message.id}`, { method: 'DELETE', token: 'panel' })).status, 404);
});

test('AI commentary stops at its daily share, so Ask and the chat check keep some, and starts again next day', () => {
  let t = 0; const batch = createCommentaryBatcher({ size: 2, perDay: 2, now: () => t }); const go = (n) => Array.from({ length: n }, () => batch({}, 1)).filter(Boolean).length;
  assert.equal(go(10), 2); t = 86400000; assert.equal(go(4), 2);
});

test('when a model has used its day, its spare is tried, and the used one rests for longer than a minute', async () => {
  let t = 0; const used = [], f = async (url) => { const m = /models\/([^:]+)/.exec(url)[1]; used.push(m); return m === 'gemini-flash-lite-latest' ? { ok: false, status: 429, json: async () => ({ error: { details: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] } }) } : { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'spare' }] } }] }) }; };
  const llm = makeLlm({ GEMINI_API_KEY: 'a' }, f, () => t); assert.equal(await llm({ system: 's', user: 'u' }), 'spare');
  t = 120000; await llm({ system: 's', user: 'u' }); assert.deepEqual(used, ['gemini-flash-lite-latest', 'gemini-3.1-flash-lite', 'gemini-3.1-flash-lite']);
  assert.deepEqual(llm.status().map(({ model, ready, state }) => ({ model, ready, state })), [{ model: 'gemini-flash-lite-latest', ready: false, state: 'limit' }, { model: 'gemini-3.1-flash-lite', ready: true, state: 'working' }]);
});

test('each AI model says what is wrong with it, and can be tried again even while it rests', async () => {
  let t = 0, fix = false; const no = (status, message) => ({ ok: false, status, json: async () => ({ error: { message } }) }), yes = { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'ok' } }], candidates: [{ content: { parts: [{ text: 'ok' }] } }] }) };
  const f = async (url, init) => { const m = /models\/([^:]+)/.exec(url)?.[1] ?? JSON.parse(init.body).model; if (fix) return yes; if (m === 'gemini-flash-lite-latest') return no(400, 'API key not valid. Please pass a valid API key.'); if (m === 'gemini-3.1-flash-lite') return no(429, 'slow down'); if (m === 'openai/gpt-oss-20b') return no(429, 'Limit on requests per day (RPD)'); if (m === 'openai/gpt-oss-120b') throw new Error('timeout'); return yes; };
  const llm = makeLlm({ GEMINI_API_KEY: 'secret-one', GROQ_API_KEY: 'secret-two' }, f, () => t), states = () => llm.status().map((x) => x.state);
  assert.deepEqual(states(), Array(5).fill('unused')); assert.ok(llm.status().every((x) => x.ready));
  await llm.check();
  const by = Object.fromEntries(llm.status().map((x) => [x.model, x])); assert.equal(by['gemini-flash-lite-latest'].state, 'key'); assert.equal(by['gemini-3.1-flash-lite'].state, 'busy'); assert.equal(by['openai/gpt-oss-20b'].state, 'limit'); assert.equal(by['openai/gpt-oss-120b'].state, 'trouble'); assert.equal(by['openai/gpt-oss-safeguard-20b'].state, 'working');
  assert.equal(by['openai/gpt-oss-safeguard-20b'].job, 'chat'); assert.equal(by['openai/gpt-oss-20b'].company, 'Groq'); assert.equal(llm.status().filter((x) => x.ready).length, 1); assert.doesNotMatch(JSON.stringify(llm.status()), /secret/);
  t = 61_000; assert.equal(llm.status().find((x) => x.model === 'gemini-3.1-flash-lite').ready, true, 'a short rest ends by itself'); assert.equal(llm.status().find((x) => x.model === 'openai/gpt-oss-20b').ready, false, 'a used-up day does not end in a minute');
  t = 86_400_001; assert.equal(llm.status().find((x) => x.model === 'openai/gpt-oss-20b').state, 'unused', 'a new day');
  fix = true; t = 90_000_000; await llm.check(); assert.deepEqual(states(), Array(5).fill('working'));
});

test('only the admin can check the AI models, and not over and over', async () => {
  let asked = 0; const llm = Object.assign(async () => 'ok', { status: () => [{ model: 'm', ready: true, state: 'working' }], check: async () => { asked++; } });
  const c = await createApp({ dbPath: ':memory:', autosim: false, seed: 1, secret: 's', redisUrl: null, llm, voice: null, adminEmail: 'boss@x.dev', adminPassword: 'Admin@12345' }); await c.listen(0); const at = `http://127.0.0.1:${c.server.address().port}`, H = { 'content-type': 'application/json', 'x-admin-panel': '1' };
  try {
    const go = (cookie) => fetch(`${at}/api/admin/ai/check`, { method: 'POST', headers: { ...H, ...(cookie ? { cookie } : {}) } }); assert.equal((await go()).status, 401); assert.equal(asked, 0);
    const cookie = (await fetch(`${at}/api/admin/login`, { method: 'POST', headers: H, body: JSON.stringify({ email: 'boss@x.dev', password: 'Admin@12345' }) })).headers.get('set-cookie').split(';')[0];
    const r = await go(cookie); assert.equal(r.status, 200); assert.equal((await r.json()).ai[0].state, 'working'); assert.equal((await go(cookie)).status, 429, 'each check uses up a little of the free limit'); assert.equal(asked, 1);
  } finally { await c.close(); }
  assert.equal((await call('/api/admin/ai/check', { method: 'POST', token: 'panel' })).status, 409, 'no key set');
});
