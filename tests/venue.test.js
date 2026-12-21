import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { FIXTURES } from '../src/game.js';
import { venueRecords } from '../src/venue.js';

const fx = FIXTURES[0], teams = fx.teams;

test('venue records are deterministic and describe past matches at that ground', () => {
  const a = venueRecords(fx.venue, teams, 5), b = venueRecords(fx.venue, teams, 5);
  assert.deepEqual(a, b);
  assert.ok(a.matches >= 10, 'enough history to be meaningful');
  assert.equal(a.venue.name, fx.venue.name);
  assert.ok(a.recent.length >= 5 && a.recent.length <= 6);
  assert.ok(a.recent.every((r) => r.result && r.teams.length === 2));
  assert.notDeepEqual(a, venueRecords(FIXTURES[1].venue, FIXTURES[1].teams, 5));
});

test('records are internally consistent', () => {
  const r = venueRecords(fx.venue, teams, 5), s = r.records;
  assert.ok(s.highestTotal.runs >= s.lowestTotal.runs);
  assert.ok(s.highestTotal.runs >= s.averageFirstInnings && s.averageFirstInnings >= s.lowestTotal.runs);
  // a successful chase scored more than the target it chased, and a successful defence won by runs
  assert.ok(s.highestChase.runs > s.highestChase.target - 1);
  assert.ok(s.lowestChase.runs <= s.highestChase.runs);
  assert.ok(s.lowestDefended.runs <= s.highestChase.target);
  assert.equal(r.batFirstWins + r.chaseWins + r.ties, r.matches);
  for (const k of ['highestTotal', 'lowestTotal', 'highestChase', 'lowestChase', 'lowestDefended']) assert.ok(s[k].team && s[k].against && s[k].season, k);
});

test('best performers are listed per team, from that team only, best first', () => {
  const r = venueRecords(fx.venue, teams, 5);
  for (const t of teams) {
    const p = r.performers.find((x) => x.team === t.name);
    assert.ok(p, `performers for ${t.name}`);
    assert.ok(p.batters.length >= 2 && p.bowlers.length >= 2);
    assert.ok(p.batters.every((b) => t.players.includes(b.name)));
    assert.ok(p.bowlers.every((b) => t.players.includes(b.name)));
    for (let i = 1; i < p.batters.length; i++) assert.ok(p.batters[i - 1].runs >= p.batters[i].runs);
    for (let i = 1; i < p.bowlers.length; i++) assert.ok(p.bowlers[i - 1].wickets >= p.bowlers[i].wickets);
    assert.ok(p.batters[0].best >= 1 && p.batters[0].innings >= 1);
  }
});

let ctx, base;
before(async () => { ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 3, oversPerInnings: 3, secret: 's' }); await ctx.listen(0); base = `http://127.0.0.1:${ctx.server.address().port}`; });
after(async () => { await ctx.close(); });
const get = async (p) => { const r = await fetch(base + p); return { status: r.status, body: await r.json() }; };

test('GET /events/:no/venue returns the ground, its records and both teams', async () => {
  const r = await get('/api/matches/demo/events/1/venue');
  assert.equal(r.status, 200);
  assert.equal(r.body.venue.name, fx.venue.name);
  assert.equal(r.body.venue.capacity, fx.venue.capacity);
  assert.ok(r.body.records.highestTotal.runs > 0);
  assert.equal(r.body.performers.length, 2);
  assert.equal((await get('/api/matches/demo/events/0/venue')).status, 404);
  assert.equal((await get('/api/matches/nope/events/1/venue')).status, 404);
});

test('GET /api/news returns cricket stories built from the match data', async () => {
  const r = await get('/api/news');
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.body.articles) && r.body.articles.length >= 4, 'has previews even before any result');
  for (const a of r.body.articles) { assert.ok(a.id && a.title && a.summary && a.kind && a.tag); assert.ok(a.title.length <= 120); }
  assert.ok(r.body.articles.some((a) => a.kind === 'preview'));
  assert.equal(new Set(r.body.articles.map((a) => a.id)).size, r.body.articles.length, 'ids are unique');
});

test('news gains a result story after a match finishes', async () => {
  const admin = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'admin@krikbuzz.live', password: 'Admin@12345' }) }).then((x) => x.json());
  for (let i = 0; i < 2; i++) await fetch(base + '/api/matches/demo/simulate', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${admin.token}` }, body: JSON.stringify({ balls: 60 }) });
  const r = await get('/api/news');
  assert.ok(r.body.articles.some((a) => a.kind === 'result'), 'a result story exists');
  const res = r.body.articles.find((a) => a.kind === 'result');
  assert.ok(res.matchNo >= 1 && res.teams.length === 2);
});
