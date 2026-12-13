import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

import base from './vitest.config.mts';

// DOM tests are too slow to repeat per mutant; the lint tool and watchdog tests do not exercise the mutated code.
// git-types type-checks the sources, which Stryker rewrites in its sandbox.
const skipped = ['lint-rules.test.ts', 'core-guard.test.ts', 'watchdog.test.ts', 'git-types.test.ts'];
const include = readdirSync('tests')
  .filter((name) => /\.test\.tsx?$/.test(name) && !skipped.includes(name))
  .filter((name) => !/happy-dom|panel-harness/.test(readFileSync(`tests/${name}`, 'utf8')))
  .map((name) => `tests/${name}`);

// Stryker has its own timeouts and runs tests in threads, where the watchdog would kill the runner.
export default defineConfig({ ...base, test: { ...base.test, include, setupFiles: [] } });
