import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

import base from './vitest.config.mts';

// stryker.config.mjs（TAP）と同じテストの集合にする
const lintTests = ['lint-rules.test.ts', 'core-guard.test.ts'];
const include = readdirSync('tests')
  .filter((name) => /\.test\.tsx?$/.test(name) && !lintTests.includes(name))
  .filter((name) => !/happy-dom|panel-harness/.test(readFileSync(`tests/${name}`, 'utf8')))
  .map((name) => `tests/vitest-exp/${name}`);

export default defineConfig({ ...base, test: { ...base.test, include } });
