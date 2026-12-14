import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');

test('watchdog: a test file that never yields is killed and fails the run', () => {
  const run = spawnSync(
    join(ROOT, 'node_modules/.bin/vitest'),
    ['run', '--config', 'tests/fixtures/watchdog/vitest.config.mts'],
    { cwd: ROOT, encoding: 'utf8', timeout: 40_000, env: { ...process.env, TEST_FILE_TIMEOUT: '2' } },
  );
  assert.equal(run.signal, null);
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /watchdog: killed a test file after 2s/);
});
