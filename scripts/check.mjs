// Checks every line of the required contract against a running app, and prints PASS or FAIL for each.
//   npm run check                                    the app on this computer, everything (makes a test account)
//   npm run check -- https://your-site               a live site, looking only: nothing is created there
//   npm run check -- https://your-site --signup      a live site, everything; leaves one test account, prediction and chat message on it
// The admin password is read from .env and sent only to an app on this computer.
try { process.loadEnvFile(); } catch { /* no .env */ }
const args = process.argv.slice(2), url = (args.find((a) => /^https?:/.test(a)) ?? 'http://localhost:3000').replace(/\/$/, '');
const local = ['localhost', '127.0.0.1'].includes(new URL(url).hostname), write = local || args.includes('--signup'), M = '/api/matches/demo';
const call = async (path, { method = 'GET', token, body } = {}) => { const r = await fetch(url + path, { method, signal: AbortSignal.timeout(60000), headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
let bad = 0, skipped = 0;
const check = async (name, fn) => { try { const [ok, note] = await fn(); if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}   ${note}`); } catch (e) { bad++; console.log(`FAIL  ${name}   ${e.message}`); } };
const skip = (name, why) => { skipped++; console.log(`SKIP  ${name}   ${why}`); };
const whole = (list, from) => list.every((b, i) => Number.isInteger(b.seq) && b.seq === from + 1 + i);

console.log(`Checking ${url}\n`); let last = 0, token, innings, over;
await check('GET /api/health', async () => { const r = await call('/api/health'); return [r.body?.status === 'ok', JSON.stringify(r.body)]; });
await check('GET /api/matches', async () => { const r = await call('/api/matches'), m = r.body.matches.find((x) => x.id === 'demo'); last = m.lastSeq; return [!!m, `the demo match is at ball ${last}`]; });
await check('GET /api/matches/:id/balls?since=', async () => { const since = Math.max(0, last - 5), { body: { balls } } = await call(`${M}/balls?since=${since}`); return [balls.length >= last - since && whole(balls, since), `asked for balls after ${since}, got ${balls[0]?.seq} to ${balls.at(-1)?.seq}, none missing`]; });
await check('WS /ws?matchId=&since=', () => new Promise((ok) => {
  const since = Math.max(0, last - 3), got = [], times = [], ws = new WebSocket(`${url.replace(/^http/, 'ws')}/ws?matchId=demo&since=${since}`);
  const end = () => { ws.close(); const gaps = times.slice(-3).map((t, i, a) => (i ? t - a[i - 1] : 0)); ok([got.length >= last - since + 3 && whole(got, since) && Math.max(...gaps) <= 3000, `${got.length} balls in order from ${got[0]?.seq}, a new one every ${(Math.max(...gaps) / 1000).toFixed(1)} s`]); };
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type === 'ball') { got.push(m); times.push(Date.now()); } }; ws.onerror = () => ok([false, 'could not connect']); setTimeout(end, 11000);
}));
await check('GET leaderboard', async () => { const r = await call(`${M}/leaderboard`); return [r.status === 200, `answered ${r.status}`]; });
await check('POST ask', async () => { const r = await call(`${M}/ask`, { method: 'POST', body: { question: 'What is the score?' } }); return [typeof r.body?.answer === 'string' && r.body.answer.length > 0, r.body?.answer]; });
await check('Signed-out visitors cannot predict or chat', async () => { const a = await call(`${M}/predictions`, { method: 'POST', body: {} }), b = await call(`${M}/chat`, { method: 'POST', body: { text: 'hi' } }); return [a.status === 401 && b.status === 401, `refused with ${a.status} and ${b.status}`]; });
await check('simulate refuses signed-out visitors', async () => { const r = await call(`${M}/simulate`, { method: 'POST', body: { balls: 1 } }); return [r.status === 401, `refused with ${r.status}`]; });
await check('The admin panel refuses visitors', async () => { const a = await call('/api/admin/overview'), b = await call('/api/admin/login', { method: 'POST', body: { email: 'nobody@example.com', password: 'not-the-password' } }); return [a.status === 401 && [401, 429].includes(b.status), `refused with ${a.status} and ${b.status}`]; });
if (!write) for (const n of ['signup and login', 'POST predictions', 'POST chat', 'simulate refuses fans']) skip(n, 'needs an account; add --signup to make a test one');
else {
  const who = { email: `check-${Date.now()}@example.com`, password: `Check-${Math.random().toString(36).slice(2)}9`, name: 'Contract check' };
  await check('POST /api/auth/signup', async () => { const r = await call('/api/auth/signup', { method: 'POST', body: who }); return [!!r.body?.token && !!r.body?.user, `answered ${r.status} with a token and a user`]; });
  await check('POST /api/auth/login', async () => { const r = await call('/api/auth/login', { method: 'POST', body: who }); token = r.body?.token; return [!!token && !!r.body?.user, `answered ${r.status} with a token and a user`]; });
  await check('POST predictions', async () => { let r; for (let i = 0; i < 20; i++) { const m = (await call(M)).body; ({ innings } = m); over = m.nextOver; if (over != null) { r = await call(`${M}/predictions`, { method: 'POST', token, body: { innings, over, bucket: '6-10' } }); if (r.status !== 409) break; } await new Promise((s) => setTimeout(s, 2000)); } return [r?.status === 201 || r?.status === 200, `innings ${innings}, over ${over}, bucket 6-10: answered ${r?.status}`]; });
  await check('POST chat', async () => { const r = await call(`${M}/chat`, { method: 'POST', token, body: { text: 'Contract check, please ignore' } }); return [r.status === 201, `answered ${r.status}`]; });
  await check('Abusive chat is blocked', async () => { const r = await call(`${M}/chat`, { method: 'POST', token, body: { text: 'you are a fucking idiot' } }); return [r.status === 422, `refused with ${r.status}`]; });
  await check('simulate refuses fans', async () => { const r = await call(`${M}/simulate`, { method: 'POST', token, body: { balls: 1 } }); return [r.status === 403, `refused with ${r.status}`]; });
}
if (local) await check('simulate works for the admin', async () => { const a = await call('/api/auth/login', { method: 'POST', body: { email: process.env.ADMIN_EMAIL ?? 'admin@krikbuzz.live', password: process.env.ADMIN_PASSWORD ?? 'Admin@12345' } }), r = await call(`${M}/simulate`, { method: 'POST', token: a.body?.token, body: { balls: 1 } }); return [r.status === 200 && r.body.balls.length === 1, `answered ${r.status}`]; });
else skip('simulate works for the admin', 'the admin password is never sent to another computer; use the admin panel there');
console.log(`\n${bad ? `${bad} FAILED` : 'Everything checked is working'}${skipped ? `, ${skipped} skipped` : ''}`); process.exitCode = bad ? 1 : 0;
