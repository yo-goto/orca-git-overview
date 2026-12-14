import assert from 'node:assert/strict';
import { test } from 'vitest';

import { createLimiter } from '../../src/worker/limiter';
import { createOperations, io } from '../../src/worker/operations';
import { run } from '../../src/worker/process';

const gate = () => {
  let release = (): void => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
};

test('a revoked request cannot resume a side effect after an asynchronous boundary', async () => {
  const operations = createOperations();
  const ready = gate();
  const held = gate();
  let wrote = false;
  const pending = operations.run('/revoked', async () => {
    ready.release();
    await held.promise;
    await io(async () => {
      wrote = true;
    });
  });
  const refused = assert.rejects(pending, /trust revoked/);
  await ready.promise;
  await operations.abort((p) => p === '/revoked');
  held.release();
  await refused;
  assert.equal(wrote, false);
  assert.equal(await operations.run('/other', async () => 'allowed'), 'allowed');
});

test('queued commands are rejected before they spawn after revocation', async () => {
  const operations = createOperations();
  const slot = createLimiter(1);
  const held = gate();
  const occupying = slot(() => held.promise);
  const pending = operations.run('/revoked', () => slot(() => run(process.execPath, ['-e', 'process.exit(0)'])));
  const refused = assert.rejects(pending, /trust revoked/);
  await operations.abort((p) => p === '/revoked');
  held.release();
  await occupying;
  await refused;
});

test('an aborted scan cannot return a cached result even if its error was caught', async () => {
  const operations = createOperations();
  const held = gate();
  const pending = operations.run(undefined, async () => {
    await held.promise;
    try {
      await io(async () => 'late');
    } catch {
      /* simulate a read fallback */
    }
    return 'stale scan';
  });
  const refused = assert.rejects(pending, /trust revoked/);
  await operations.abort(() => false);
  held.release();
  await refused;
});
