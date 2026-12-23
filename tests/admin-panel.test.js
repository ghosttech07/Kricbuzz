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
  assert.deepEqual(llm.status(), [{ model: 'gemini-flash-lite-latest', ready: false }, { model: 'gemini-3.1-flash-lite', ready: true }]);
});
