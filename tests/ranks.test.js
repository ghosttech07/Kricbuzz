import { clientCode } from './client.js';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../src/app.js';
import { allRankings, NATIONS } from '../src/ranks.js';
import { flag } from '../public/flags.js';

const WEEK = 604800000, NOW = Date.parse('2026-12-26T00:00:00Z'), app = clientCode;
let ctx, base;
before(async () => { ctx = await createApp({ dbPath: ':memory:', autosim: false, seed: 4, oversPerInnings: 3, secret: 's' }); await ctx.listen(0); base = `http://127.0.0.1:${ctx.server.address().port}`; });
after(() => ctx.close());

test('men are ranked in ODI, T20I and Test, women in ODI and T20I, in the four lists', async () => {
  const d = await (await fetch(`${base}/api/rankings`)).json();
  assert.deepEqual(Object.keys(d.men), ['odi', 't20i', 'test']); assert.deepEqual(Object.keys(d.women), ['odi', 't20i']); assert.equal(d.simulated, true);
  for (const [side, formats] of [['men', d.men], ['women', d.women]]) for (const [f, x] of Object.entries(formats)) {
    assert.deepEqual(Object.keys(x), ['teams', 'batting', 'bowling', 'allRounders']);
    assert.equal(x.teams.length, f === 'test' ? 12 : 20, `${side} ${f} teams`);
    for (const k of ['batting', 'bowling', 'allRounders']) assert.equal(x[k].length, 20, `${side} ${f} ${k}`);
    for (const k of Object.keys(x)) { assert.deepEqual(x[k].map((r) => r.rank), x[k].map((_, i) => i + 1)); assert.ok(x[k].every((r, i) => !i || x[k][i - 1].rating >= r.rating), 'best first'); assert.equal(new Set(x[k].map((r) => r.name)).size, x[k].length); }
    for (const t of x.teams) { assert.equal(Math.round(t.points / t.matches), t.rating, t.name); assert.equal(t.name.endsWith(' Women'), side === 'women'); }
    for (const p of [...x.batting, ...x.bowling]) assert.ok(Number.isInteger(p.move) && p.rating >= 1 && p.rating <= 1000 && p.team && p.flag);
  }
});

test('the lists stay the same through a week and move with the next one', () => {
  const a = allRankings([], [], [], NOW), b = allRankings([], [], [], NOW + 1000), c = allRankings([], [], [], NOW + WEEK);
  assert.deepEqual(a, b); assert.notDeepEqual(a.men.odi.batting, c.men.odi.batting);
  const was = new Map(a.men.odi.batting.map((x) => [x.name, x.rank])); for (const x of c.men.odi.batting) assert.equal(x.move, was.get(x.name) - x.rank, x.name);
});

test('a match in the app moves the T20I table: the winner gains, the loser drops, the other formats stay', () => {
  const m = (a, b, x, y) => ({ matchNo: 1, teams: [{ name: a, runs: x }, { name: b, runs: y }] }), at = (r, f, n) => r.men[f].teams.find((t) => t.name === n);
  const none = allRankings([], [], [], NOW), won = allRankings([], [], Array(8).fill(m('Pakistan', 'India', 9, 1)), NOW);
  assert.ok(at(won, 't20i', 'Pakistan').points / at(won, 't20i', 'Pakistan').matches > at(none, 't20i', 'Pakistan').points / at(none, 't20i', 'Pakistan').matches);
  assert.ok(at(won, 't20i', 'India').rating < at(none, 't20i', 'India').rating); assert.equal(at(won, 't20i', 'India').matches, at(none, 't20i', 'India').matches + 8);
  assert.deepEqual(won.men.odi, none.men.odi); assert.deepEqual(won.men.test, none.men.test);
});

test('every ranked country has its own flag', () => {
  const all = new Set([...NATIONS.men, ...NATIONS.women].map((n) => n.flag)); assert.ok(all.size >= 20);
  const drawn = new Set([...all].map((f) => { assert.match(flag(f), /^<svg /, f); return flag(f); })); assert.equal(drawn.size, all.size); assert.equal(flag('nowhere'), '');
});

test('the page has the four tabs, the formats and Men or Women, and says the numbers are made up', () => {
  for (const t of ["['teams', 'Team']", "['batting', 'Batter']", "['bowling', 'Bowler']", "['allRounders', 'All Rounder']", "['odi', 'ODI']", "['t20i', 'T20I']", "['test', 'Test']"]) assert.ok(app.includes(t), t);
  const v = app.slice(app.indexOf('function rankingsView('), app.indexOf('\n}\n', app.indexOf('function rankingsView(')));
  assert.match(v, /h\('select'/); assert.match(v, /'Women'/); assert.match(v, /'Matches'.*'Points'/); assert.match(v, /not official ICC/); assert.match(v, /h\('table'/);
});
