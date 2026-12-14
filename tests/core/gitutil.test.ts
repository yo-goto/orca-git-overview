import assert from 'node:assert/strict';
import { test } from 'vitest';

import { parseFiles, parseNameStatus } from '../../src/core/git/parse';
import { unquoteC } from '../../src/core/git/quote';

import { createLimiter } from '../../src/worker/limiter';

test('unquoteC leaves unquoted paths alone', () => {
  assert.equal(unquoteC('src/a.ts'), 'src/a.ts');
  assert.equal(unquoteC('"'), '"');
});

test('unquoteC decodes escapes, quotes and UTF-8 octals', () => {
  assert.equal(unquoteC('"a\\"b.txt"'), 'a"b.txt');
  assert.equal(unquoteC('"tab\\tname"'), 'tab\tname');
  assert.equal(unquoteC('"nl\\nname"'), 'nl\nname');
  assert.equal(unquoteC('"back\\\\slash"'), 'back\\slash');
  assert.equal(unquoteC('"caff\\303\\250"'), 'caffè');
});

test('parseFiles and parseNameStatus decode quoted paths', () => {
  const st = '? "a\\"b.txt"\n';
  assert.equal(parseFiles(st)[0]!.path, 'a"b.txt');
  const ns = 'R100\t"old\\tname"\t"new\\tname"\n';
  const [f] = parseNameStatus(ns);
  assert.equal(f!.path, 'new\tname');
  assert.equal(f!.origPath, 'old\tname');
});

test('createLimiter: never above the maximum, FIFO order, slot freed if the job fails', async () => {
  const limited = createLimiter(2);
  let running = 0;
  let peak = 0;
  const order: number[] = [];
  const job = (i: number, fail = false) =>
    limited(async () => {
      order.push(i);
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      if (fail) throw new Error('boom');
      return i;
    });
  const res = await Promise.allSettled([job(0), job(1, true), job(2), job(3), job(4)]);
  assert.equal(peak, 2);
  assert.deepEqual(order, [0, 1, 2, 3, 4]);
  assert.equal(res.filter((r) => r.status === 'rejected').length, 1);
  // The state is clean again: a new job starts right away.
  assert.equal(await job(9), 9);
});
