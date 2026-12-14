import assert from 'node:assert/strict';
import { test } from 'vitest';

import { coalesce, latest, pool } from '../../src/panel/async';

const gate = () => {
  let open!: () => void;
  const wait = new Promise<void>((r) => (open = r));
  return { wait, open };
};

test('coalesce: calls made while running merge into one more run', async () => {
  const gates = [gate(), gate()];
  let runs = 0;
  const go = coalesce(() => gates[runs++]!.wait);

  const first = go();
  void go();
  void go();
  assert.equal(runs, 1);
  gates[0]!.open();
  gates[1]!.open();
  await first;
  assert.equal(runs, 2);
});

test('coalesce: a failed run does not block the next one', async () => {
  let runs = 0;
  const go = coalesce(async () => {
    if (++runs === 1) throw new Error('boom');
  });
  await assert.rejects(go(), /boom/);
  await go();
  assert.equal(runs, 2);
});

test('latest: only the newest ticket is current', () => {
  const next = latest();
  const first = next();
  assert.equal(first(), true);
  const second = next();
  assert.deepEqual([first(), second()], [false, true]);
});

test('pool: runs every item, never more than the limit at once', async () => {
  let running = 0;
  let peak = 0;
  const done: number[] = [];
  await pool([1, 2, 3, 4, 5], 2, async (n) => {
    peak = Math.max(peak, ++running);
    await new Promise((r) => setImmediate(r));
    running--;
    done.push(n);
  });
  assert.equal(peak, 2);
  assert.deepEqual(
    done.sort((a, b) => a - b),
    [1, 2, 3, 4, 5],
  );
});
