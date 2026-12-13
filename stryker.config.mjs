// Run through `nu scripts/mutate.nu <worktree> <file>...`.
export default {
  plugins: ['@stryker-mutator/vitest-runner', '@stryker-mutator/typescript-checker'],
  testRunner: 'vitest',
  vitest: { configFile: 'vitest.mutation.config.mts', related: false },
  checkers: ['typescript'],
  tsconfigFile: 'tsconfig.json',
  concurrency: 4,
  // A timeout counts as detected, so leave room for the slow git tests under load.
  timeoutMS: 30_000,
  reporters: ['clear-text', 'progress', 'json'],
  cleanTempDir: 'always',
};
