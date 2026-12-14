import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

import base from './vitest.config.mts';

// DOM tests are too slow to repeat per mutant; the lint tool and watchdog tests do not exercise the mutated code.
// git-types and glossary check source text rather than the instrumented modules served by Vite.
const skipped = ['lint-rules.test.ts', 'core-guard.test.ts', 'watchdog.test.ts', 'git-types.test.ts', 'glossary.test.ts'];
const include = readdirSync('tests')
  .filter((name) => /\.test\.tsx?$/.test(name) && !skipped.includes(name))
  .filter((name) => !/happy-dom|panel-harness/.test(readFileSync(`tests/${name}`, 'utf8')))
  .map((name) => `tests/${name}`);

// Mutator manages its own worker timeouts; the file watchdog would kill its runner.
export default defineConfig({ ...base, test: { ...base.test, include, setupFiles: [] } });
