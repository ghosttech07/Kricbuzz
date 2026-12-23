import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as news from '../src/news.js';

test('news says "0 sixes", not "0 sixs"', () => {
  assert.equal(news.plural(0, 'six'), '0 sixes'); assert.equal(news.plural(1, 'six'), '1 six'); assert.equal(news.plural(3, 'four'), '3 fours');
});
