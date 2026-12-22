import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../src/store.js';
import { backfill } from '../src/simulator.js';
import { mulberry32 } from '../src/game.js';

test('backfill plays whole matches into an empty store and does nothing to one with history', () => {
  const store = new Store(':memory:', { oversLimit: 2 });
  assert.equal(backfill(store, { matches: 3, rng: mulberry32(1), oversLimit: 2 }), 3);
  assert.equal(store.getState('demo').innings, 7, 'ready to start match 4');
  const last = store.lastSeq('demo');
  assert.equal(backfill(store, { matches: 3, rng: mulberry32(1), oversLimit: 2 }), 0);
  assert.equal(store.lastSeq('demo'), last);
  store.close();
});
