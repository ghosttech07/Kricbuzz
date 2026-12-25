// The chat filter that works when no AI can be reached.
import test from 'node:test';
import assert from 'node:assert/strict';
import { moderateHeuristic as m } from '../src/ai.js';

const BAD = ['you suck', 'bhen ke lode', 'saala kutta', 'phuck you', 'fck you', 'fcuk you', 'he should be shot dead', 'bsdk', 'lodu', 'tu gadha hai', 'nude pics bhejo', 'gaand maar', 'ass hole', 'i hope you die', 'u r a dog', 'jerk off', 'you are a jerk', 'screw you',
  'f\u057dck you', '\u0455hit player', 'नालायक कुत्ते', 'dengey', 'naa kodaka', 'otha', 'loose fellow you', 'you bloody fool', 'dirty pig you are', 'you should die',
  'motherf***er', 'bh*nchod', 's**t umpire', 'shut your mouth', 'maa chuda', 'ullu ka pattha', 'suar ka baccha', 'you are brain dead', 'you filthy animal', 'i will find you and beat you', 'i want to slap you', 'burn in hell', 'dumb ass', 'jhatu player', 'sule maga'];
const GOOD = ['that should be shot of the day', 'there is a dog on the field', 'kutta ground pe aa gaya', 'you fool nobody with that googly', 'he should be dropped', 'India suck at death bowling', 'the pigeon is back on the pitch', 'he screwed the ball back', 'you have to be kidding', 'you hope for rain', 'die hard fan here', 'jerky start to the innings',
  'dogged batting from you lot', 'Mr Dickson is batting', 'loose ball, put away', 'hot dog at the stadium', 'my son koduku loves cricket', 'mother of all sixes', 'he was hanging back in the crease', 'burnt out bowler', 'the umpire should be kinder', 'you must see that six', 'killer yorker',
  'hot at the ground', 'I want to see you win', 'brainless running between the wickets', 'he is an animal with the bat', 'what a peach of a shot', 'shut the door on them', '4* hotel near the ground', 'a sexy cover drive'];
test('abuse is blocked: spelt oddly, in letters that only look Latin, or in Indian languages', () => { for (const t of BAD) assert.equal(m(t).blocked, true, t); });
test('and ordinary cricket talk that looks like it is not', () => { for (const t of GOOD) assert.equal(m(t).blocked, false, t); });
