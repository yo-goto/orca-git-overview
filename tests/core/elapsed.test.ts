import assert from 'node:assert/strict';
import { test } from 'vitest';

import { elapsedSince } from '../../src/core/panel/elapsed';

const NOW = Date.UTC(2026, 11, 15, 12, 0);
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const ago = (ms: number) => elapsedSince(NOW, NOW - ms);

test('elapsedSince: under a minute, and a time in the future, is now', () => {
  assert.deepEqual(ago(0), { unit: 'now' });
  assert.deepEqual(ago(59 * SECOND), { unit: 'now' });
  assert.deepEqual(ago(-5 * DAY), { unit: 'now' });
});

test('elapsedSince: switches to the next unit exactly at its size', () => {
  assert.deepEqual(ago(MINUTE), { unit: 'minute', n: 1 });
  assert.deepEqual(ago(HOUR - SECOND), { unit: 'minute', n: 59 });
  assert.deepEqual(ago(HOUR), { unit: 'hour', n: 1 });
  assert.deepEqual(ago(DAY - SECOND), { unit: 'hour', n: 23 });
  assert.deepEqual(ago(DAY), { unit: 'day', n: 1 });
  assert.deepEqual(ago(7 * DAY - SECOND), { unit: 'day', n: 6 });
  assert.deepEqual(ago(7 * DAY), { unit: 'week', n: 1 });
  assert.deepEqual(ago(30 * DAY - SECOND), { unit: 'week', n: 4 });
  assert.deepEqual(ago(30 * DAY), { unit: 'month', n: 1 });
  assert.deepEqual(ago(365 * DAY - SECOND), { unit: 'month', n: 12 });
  assert.deepEqual(ago(365 * DAY), { unit: 'year', n: 1 });
});

test('elapsedSince: rounds down inside a unit', () => {
  assert.deepEqual(ago(3 * HOUR + 59 * MINUTE), { unit: 'hour', n: 3 });
  assert.deepEqual(ago(800 * DAY), { unit: 'year', n: 2 });
});
