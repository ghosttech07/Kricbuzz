import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createApp } from '../src/app.js';
import { scoreboard, statsOf, bucketOf, pointsFor } from '../src/game.js';

let ctx, base, adminToken, fanToken, fan2Token;
const api = async (path, { method = 'GET', body, token } = {}) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await res.json(); } catch {}
  return { status: res.status, body: json, headers: res.headers };
};
const bowl = (n) => api('/api/matches/demo/simulate', { method: 'POST', token: adminToken, body: { balls: n } });
const signup = async (email, name = 'Fan') => (await api('/api/auth/signup', { method: 'POST', body: { email, password: 'password123', name } })).body.token;

before(async () => {
  ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 1, oversPerInnings: 3, adminEmail: 'admin@test.dev', adminPassword: 'Admin@12345', secret: 'test-secret' });
  await ctx.listen(0);
  base = `http://127.0.0.1:${ctx.server.address().port}`;
  adminToken = (await api('/api/auth/login', { method: 'POST', body: { email: 'admin@test.dev', password: 'Admin@12345' } })).body.token;
  fanToken = await signup('fan1@test.dev', 'Fan One');
  fan2Token = await signup('fan2@test.dev', 'Fan Two');
});
after(async () => { await ctx.close(); });

const openWs = (since) => new Promise((resolve, reject) => {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?matchId=demo&since=${since}`);
  ws.msgs = []; ws.on('message', (d) => ws.msgs.push(JSON.parse(d)));
  ws.on('open', () => resolve(ws)); ws.on('error', reject);
});
const until = async (fn, ms = 2000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await new Promise((r) => setTimeout(r, 10)); } return false; };

test('GET /api/health', async () => {
  const r = await api('/api/health'); assert.equal(r.status, 200); assert.deepEqual(r.body, { status: 'ok' });
});

test('auth: signup, duplicate, validation, login, bad password; role cannot be self-assigned', async () => {
  const s = await api('/api/auth/signup', { method: 'POST', body: { email: 'new@test.dev', password: 'password123', name: 'New', role: 'admin' } });
  assert.equal(s.status, 201); assert.ok(s.body.token); assert.equal(s.body.user.role, 'fan'); assert.equal(s.body.user.password, undefined);
  assert.equal((await api('/api/auth/signup', { method: 'POST', body: { email: 'new@test.dev', password: 'password123', name: 'New' } })).status, 409);
  assert.equal((await api('/api/auth/signup', { method: 'POST', body: { email: 'bad', password: 'x', name: '' } })).status, 400);
  const l = await api('/api/auth/login', { method: 'POST', body: { email: 'new@test.dev', password: 'password123' } });
  assert.equal(l.status, 200); assert.ok(l.body.token);
  assert.equal((await api('/api/auth/login', { method: 'POST', body: { email: 'new@test.dev', password: 'wrongpass1' } })).status, 401);
});

test('simulate is admin only: 401 anonymous, 403 fan, 200 admin; forged token rejected', async () => {
  assert.equal((await api('/api/matches/demo/simulate', { method: 'POST' })).status, 401);
  assert.equal((await api('/api/matches/demo/simulate', { method: 'POST', token: fanToken })).status, 403);
  assert.equal((await api('/api/matches/demo/simulate', { method: 'POST', token: fanToken + 'x' })).status, 401);
  const ok = await bowl(3); assert.equal(ok.status, 200); assert.equal(ok.body.balls.length, 3);
});

test('matches list and balls?since returns every later ball in order with a correct scoreboard', async () => {
  await bowl(10);
  const list = await api('/api/matches'); assert.equal(list.status, 200);
  assert.ok(list.body.matches.some((m) => m.id === 'demo'));
  const all = (await api('/api/matches/demo/balls?since=0')).body.balls;
  const seqs = all.map((b) => b.seq);
  assert.deepEqual(seqs, [...seqs].sort((a, b) => a - b)); assert.equal(new Set(seqs).size, seqs.length);
  assert.equal(seqs[0], 1);
  const tail = (await api(`/api/matches/demo/balls?since=${seqs[4]}`)).body.balls;
  assert.deepEqual(tail.map((b) => b.seq), seqs.slice(5));
  const m = (await api('/api/matches/demo')).body;
  const inn = all.filter((b) => b.innings === m.innings);
  const sb = scoreboard(inn);
  assert.equal(m.score.runs, sb.runs); assert.equal(m.score.wickets, sb.wickets); assert.equal(m.score.overs, sb.overs); assert.equal(m.score.runRate, sb.runRate);
  const last = all.at(-1); assert.equal(last.score.runs, scoreboard(all.filter((b) => b.innings === last.innings)).runs);
});

test('websocket: reconnect with last seq replays every missed ball in order, then live, no dupes', async () => {
  const start = (await api('/api/matches/demo')).body.lastSeq;
  await bowl(4);
  const ws = await openWs(start);
  await bowl(3);
  assert.ok(await until(() => ws.msgs.filter((m) => m.type === 'ball').length >= 7));
  const seqs = ws.msgs.filter((m) => m.type === 'ball').map((m) => m.seq);
  assert.deepEqual(seqs, Array.from({ length: 7 }, (_, i) => start + 1 + i));
  ws.close();
});

test('websocket: live message arrives within 1s of the ball', async () => {
  const ws = await openWs((await api('/api/matches/demo')).body.lastSeq);
  const t0 = Date.now(); await bowl(1);
  assert.ok(await until(() => ws.msgs.some((m) => m.type === 'ball'), 1000)); assert.ok(Date.now() - t0 < 1000);
  ws.close();
});

test('predictions: validation, auth, lock when over starts, one per over, scoring and leaderboard', async () => {
  while ((await api('/api/matches/demo')).body.nextOver === null) await bowl(1);
  const st = (await api('/api/matches/demo')).body;
  const target = { innings: st.innings, over: st.nextOver };
  const post = (token, bucket, extra = {}) => api('/api/matches/demo/predictions', { method: 'POST', token, body: { ...target, bucket, ...extra } });
  assert.equal((await post(null, '0-5')).status, 401);
  assert.equal((await post(fanToken, '99-100')).status, 400);
  assert.equal((await post(fanToken, '6-10', { over: -1 })).status, 400);
  assert.equal((await post(fanToken, '6-10')).status, 201);
  assert.equal((await post(fanToken, '0-5')).status, 409);
  const race = await Promise.all([post(fan2Token, '0-5'), post(fan2Token, '11+')]);
  assert.deepEqual(race.map((r) => r.status).sort(), [201, 409]);
  const mine = (await api('/api/matches/demo/predictions/me', { token: fan2Token })).body.predictions;
  assert.equal(mine.length, 1);

  // bowl until over `target.over` starts: predictions now locked
  while ((await api('/api/matches/demo')).body.nextOver === target.over && (await api('/api/matches/demo')).body.innings === target.innings) await bowl(1);
  const locked = await post(fanToken, '11+', { over: target.over }); assert.equal(locked.status, 409);

  // finish the over: bowl until the following over has started (or the innings ended)
  for (let i = 0; i < 60; i++) {
    const all = (await api('/api/matches/demo/balls?since=0')).body.balls;
    if (all.some((b) => b.innings === target.innings && b.over === target.over + 1) || all.some((b) => b.innings > target.innings)) break;
    await bowl(1);
  }
  const balls = (await api('/api/matches/demo/balls?since=0')).body.balls.filter((b) => b.innings === target.innings && b.over === target.over);
  const actual = bucketOf(balls.reduce((s, b) => s + b.total, 0));
  const lb = (await api('/api/matches/demo/leaderboard')).body.leaderboard;
  const f1 = lb.find((e) => e.name === 'Fan One'), f2 = lb.find((e) => e.name === 'Fan Two');
  assert.equal(f1.points, pointsFor('6-10', actual));
  assert.equal(f2.points, pointsFor(race[0].status === 201 ? '0-5' : '11+', actual));
  assert.ok(lb[0].points >= lb.at(-1).points);
});

test('chat: auth required, abuse blocked with 422, rate limit 5 per 10s, history', async () => {
  const chat = (token, text) => api('/api/matches/demo/chat', { method: 'POST', token, body: { text } });
  assert.equal((await chat(null, 'hi')).status, 401);
  assert.equal((await chat(fanToken, '')).status, 400);
  const abuse = await chat(fanToken, 'you are a f*cking bastard'); assert.equal(abuse.status, 422);
  const token = await signup('chatter@test.dev', 'Chatter');
  const ws = await openWs((await api('/api/matches/demo')).body.lastSeq);
  const codes = []; for (let i = 0; i < 6; i++) codes.push((await chat(token, `what a match ${i}`)).status);
  assert.deepEqual(codes, [201, 201, 201, 201, 201, 429]);
  assert.ok(await until(() => ws.msgs.filter((m) => m.type === 'chat').length >= 5));
  assert.equal(ws.msgs.some((m) => m.type === 'chat' && /bastard/.test(m.text)), false);
  const hist = (await api('/api/matches/demo/chat')).body.messages; assert.ok(hist.length >= 5); ws.close();
});

test('ask the match: grounded answer from stored data, refuses unknowable questions', async () => {
  const m = (await api('/api/matches/demo')).body;
  const balls = (await api(`/api/matches/demo/balls?since=0`)).body.balls.filter((b) => b.innings === m.innings);
  const top = statsOf(balls).batters[0];
  const a = await api('/api/matches/demo/ask', { method: 'POST', body: { question: 'Who is the top scorer?' } });
  assert.equal(a.status, 200); assert.match(a.body.answer, new RegExp(top.name)); assert.match(a.body.answer, new RegExp(`\\b${top.runs}\\b`));
  const r = await api('/api/matches/demo/ask', { method: 'POST', body: { question: 'How many runs did Virat Kohli score?' } });
  assert.equal(r.status, 200); assert.doesNotMatch(r.body.answer, /\d/); assert.match(r.body.answer, /can't|cannot|only/i);
  assert.equal((await api('/api/matches/demo/ask', { method: 'POST', body: {} })).status, 400);
  assert.equal((await api('/api/matches/nope/ask', { method: 'POST', body: { question: 'score?' } })).status, 404);
});

test('innings summary with exactly 3 highlights is produced when an innings ends', async () => {
  const start = (await api('/api/matches/demo')).body.innings;
  for (let i = 0; i < 40 && (await api('/api/matches/demo')).body.innings === start; i++) await bowl(6);
  const s = await api(`/api/matches/demo/summary?innings=${start}`);
  assert.equal(s.status, 200); assert.equal(s.body.highlights.length, 3);
  assert.match(s.body.summary, /\d/);
});

test('every ball carries a commentary line immediately', async () => {
  const balls = (await api('/api/matches/demo/balls?since=0')).body.balls;
  assert.ok(balls.every((b) => typeof b.commentary === 'string' && b.commentary.length > 5));
});

test('match view exposes inningsStartSeq so clients can load the whole current innings', async () => {
  const m = (await api('/api/matches/demo')).body;
  const all = (await api('/api/matches/demo/balls?since=0')).body.balls;
  const first = all.find((b) => b.innings === m.innings);
  assert.equal(m.inningsStartSeq, first ? first.seq : m.lastSeq + 1);
  assert.ok(m.atCrease.striker && m.atCrease.nonStriker);
});

test('game logic is served to the browser as a shared ES module', async () => {
  const res = await fetch(`${base}/shared/game.js`);
  assert.equal(res.status, 200); assert.match(res.headers.get('content-type'), /javascript/);
  assert.match(await res.text(), /export function buildScorecard/);
});

/* ---- account + match list (home screen) ---- */
test('signup stores an optional phone; invalid phone is rejected', async () => {
  const ok = await api('/api/auth/signup', { method: 'POST', body: { email: 'ph@test.dev', password: 'password123', name: 'Phone Fan', phone: '+91 98765 43210' } });
  assert.equal(ok.status, 201); assert.equal(ok.body.user.phone, '+919876543210');
  const none = await api('/api/auth/signup', { method: 'POST', body: { email: 'nophone@test.dev', password: 'password123', name: 'No Phone' } });
  assert.equal(none.status, 201); assert.equal(none.body.user.phone, null);
  const bad = await api('/api/auth/signup', { method: 'POST', body: { email: 'badph@test.dev', password: 'password123', name: 'Bad', phone: 'call me' } });
  assert.equal(bad.status, 400); assert.equal(bad.body.error.code, 'invalid_phone');
});

test('GET /api/me needs auth and returns profile with prediction stats', async () => {
  assert.equal((await api('/api/me')).status, 401);
  const me = await api('/api/me', { token: fanToken });
  assert.equal(me.status, 200);
  assert.equal(me.body.user.email, 'fan1@test.dev'); assert.equal(me.body.user.name, 'Fan One'); assert.equal(me.body.user.role, 'fan');
  assert.equal(typeof me.body.user.createdAt, 'number'); assert.equal(me.body.user.password, undefined); assert.equal(me.body.user.pass_hash, undefined);
  for (const k of ['predictions', 'points', 'exact']) assert.equal(typeof me.body.stats[k], 'number');
});

test('PATCH /api/me updates name and phone only; email and role are immutable', async () => {
  const t = await signup('edit@test.dev', 'Before');
  const r = await api('/api/me', { method: 'PATCH', token: t, body: { name: 'After', phone: '9876543210', email: 'hacker@test.dev', role: 'admin' } });
  assert.equal(r.status, 200); assert.equal(r.body.user.name, 'After'); assert.equal(r.body.user.phone, '9876543210');
  assert.equal(r.body.user.email, 'edit@test.dev'); assert.equal(r.body.user.role, 'fan');
  assert.equal((await api('/api/me', { method: 'PATCH', token: t, body: { name: '' } })).status, 400);
  assert.equal((await api('/api/me', { method: 'PATCH', body: { name: 'x' } })).status, 401);
  assert.equal((await api('/api/me', { method: 'PATCH', token: t, body: { phone: null } })).body.user.phone, null);
});

test('GET /api/matches/:id/results lists completed matches (two innings each), newest first, with a result line', async () => {
  for (let i = 0; i < 12 && (await api('/api/matches/demo')).body.innings < 3; i++) await bowl(60);
  const cur = (await api('/api/matches/demo')).body.innings;
  const r = await api('/api/matches/demo/results'); assert.equal(r.status, 200);
  assert.equal(r.body.results.length, Math.floor((cur - 1) / 2));
  const all = (await api('/api/matches/demo/balls?since=0')).body.balls;
  const last = (inn) => all.filter((b) => b.innings === inn).at(-1).score;
  const [m] = r.body.results; // newest first
  assert.equal(m.matchNo, r.body.results.length);
  const a = last(m.matchNo * 2 - 1), b = last(m.matchNo * 2);
  assert.deepEqual(m.teams.map((t) => [t.runs, t.wickets]), [[a.runs, a.wickets], [b.runs, b.wickets]]);
  assert.match(m.result, /won by \d+ (runs?|wickets?)|tied/);
  const winnerByRuns = b.runs > a.runs ? m.teams[1].name : a.runs > b.runs ? m.teams[0].name : null;
  if (winnerByRuns) assert.ok(m.result.startsWith(winnerByRuns)); else assert.match(m.result, /tied/);
  assert.equal((await api('/api/matches/nope/results')).status, 404);
});

test('results expose the seq range of each match so a client can fetch just its balls', async () => {
  const { results } = (await api('/api/matches/demo/results')).body;
  const m = results[0], [from, to] = m.range;
  const slice = (await api(`/api/matches/demo/balls?since=${from - 1}&limit=${to - from + 1}`)).body.balls;
  assert.equal(slice[0].seq, from); assert.equal(slice.at(-1).seq, to);
  assert.deepEqual([...new Set(slice.map((b) => b.innings))], [m.matchNo * 2 - 1, m.matchNo * 2]);
});

test('match view and results name the competition and the two sides', async () => {
  const m = (await api('/api/matches/demo')).body;
  assert.equal(typeof m.competition, 'string'); assert.equal(m.teams.length, 2);
  assert.ok(m.teams.some((t) => t.name === m.battingTeam)); assert.ok(m.teams.every((t) => /^\/teams\/[a-z0-9-]+\.svg$/.test(t.logo)));
  const r = (await api('/api/matches/demo/results')).body.results[0];
  assert.equal(typeof r.competition, 'string'); assert.equal(r.teams.length, 2);
});

test('a toss decides who bats first; it is stored, shown on the match view, and consistent with the balls and results', async () => {
  const m = (await api('/api/matches/demo')).body;
  assert.ok(m.toss, 'the live match has had its toss');
  assert.ok(m.teams.some((t) => t.name === m.toss.winner)); assert.ok(['bat', 'bowl'].includes(m.toss.decision));
  assert.match(m.toss.text, /won the toss and chose to (bat|bowl) first/);
  assert.deepEqual((await api('/api/matches/demo')).body.toss, m.toss, 'stored, not re-flipped');
  const first = m.toss.decision === 'bat' ? m.toss.winner : m.teams.find((t) => t.name !== m.toss.winner).name;
  assert.equal(m.battingFirst, first);
  const balls = (await api('/api/matches/demo/balls?since=0')).body.balls;
  const fb = balls.find((b) => b.innings === m.matchNo * 2 - 1); if (fb) assert.equal(fb.battingTeam, first);
  for (const r of (await api('/api/matches/demo/results')).body.results) {
    assert.ok(r.toss, 'finished match has a toss'); assert.equal(r.teams[0].name, r.toss.decision === 'bat' ? r.toss.winner : r.teams.find((t) => t.name !== r.toss.winner).name);
  }
});

test('each new match gets its own toss when the previous one ends', async () => {
  const start = (await api('/api/matches/demo')).body.matchNo;
  for (let i = 0; i < 12 && (await api('/api/matches/demo')).body.matchNo === start; i++) await bowl(60);
  const next = (await api('/api/matches/demo')).body;
  assert.ok(next.matchNo > start); assert.ok(next.toss, 'new match has a toss before its first ball');
});

test('the match view and results carry the venue', async () => {
  const m = (await api('/api/matches/demo')).body;
  assert.ok(m.venue.name && m.venue.city && m.venue.capacity > 0);
  for (const r of (await api('/api/matches/demo/results')).body.results) assert.ok(r.venue.name);
});

test('event overview: venue, status and stands with seats left', async () => {
  const cur = (await api('/api/matches/demo')).body.matchNo;
  const live = (await api(`/api/matches/demo/events/${cur}`)).body;
  assert.equal(live.status, 'live'); assert.equal(live.matchNo, cur); assert.ok(live.venue.name); assert.equal(live.teams.length, 2);
  assert.ok(live.stands.length >= 3 && live.stands.every((s) => s.price > 0 && s.available > 0));
  assert.equal((await api(`/api/matches/demo/events/${cur + 2}`)).body.status, 'upcoming');
  assert.equal((await api('/api/matches/demo/events/0')).status, 404);
  assert.equal((await api('/api/matches/demo/events/abc')).status, 404);
});

test('tickets: sign-in required, validated, priced, reduces seats left, listed under my tickets', async () => {
  const cur = (await api('/api/matches/demo')).body.matchNo, path = `/api/matches/demo/events/${cur + 1}/tickets`;
  assert.equal((await api(path, { method: 'POST', body: { stand: 'general', qty: 2 } })).status, 401);
  assert.equal((await api(path, { method: 'POST', token: fanToken, body: { stand: 'nope', qty: 2 } })).status, 400);
  for (const qty of [0, 7, 1.5, '2']) assert.equal((await api(path, { method: 'POST', token: fanToken, body: { stand: 'general', qty } })).status, 400, String(qty));
  const before = (await api(`/api/matches/demo/events/${cur + 1}`)).body.stands.find((s) => s.id === 'general');
  const ok = await api(path, { method: 'POST', token: fanToken, body: { stand: 'general', qty: 3 } });
  assert.equal(ok.status, 201); const t = ok.body.ticket;
  assert.match(t.ref, /^KB-[A-Z0-9]{8}$/); assert.equal(t.qty, 3); assert.equal(t.total, before.price * 3); assert.equal(t.matchNo, cur + 1); assert.ok(t.venue.name);
  const after = (await api(`/api/matches/demo/events/${cur + 1}`)).body.stands.find((s) => s.id === 'general');
  assert.equal(after.available, before.available - 3);
  const mine = (await api('/api/me/tickets', { token: fanToken })).body.tickets;
  assert.ok(mine.some((x) => x.ref === t.ref)); assert.equal((await api('/api/me/tickets', { token: fan2Token })).body.tickets.some((x) => x.ref === t.ref), false);
  assert.equal((await api('/api/me/tickets')).status, 401);
});

test('tickets: a finished match cannot be booked, and a stand cannot oversell', async () => {
  const cur = (await api('/api/matches/demo')).body.matchNo;
  if (cur > 1) assert.equal((await api(`/api/matches/demo/events/${cur - 1}/tickets`, { method: 'POST', token: fanToken, body: { stand: 'general', qty: 1 } })).status, 409);
  const ev = (await api(`/api/matches/demo/events/${cur + 3}`)).body, fam = ev.stands.find((s) => s.id === 'family');
  ctx.store.asServer(() => ctx.store.q('INSERT INTO tickets(ref,user_id,match_id,match_no,stand,qty,total,created_at) VALUES(?,?,?,?,?,?,?,?)').run('KB-SEEDSEED', 1, 'demo', cur + 3, 'family', fam.available - 1, 0, Date.now()));
  const r = await api(`/api/matches/demo/events/${cur + 3}/tickets`, { method: 'POST', token: fanToken, body: { stand: 'family', qty: 2 } });
  assert.equal(r.status, 409); assert.equal(r.body.error, 'not_enough_seats');
});

test('match title always names the two teams actually playing', async () => {
  const list = (await api('/api/matches')).body.matches;
  const one = (await api('/api/matches/demo')).body;
  for (const m of [list.find((x) => x.id === 'demo'), one]) assert.equal(m.title, `${m.teams[0].name} vs ${m.teams[1].name}`);
});
