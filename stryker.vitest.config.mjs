import base from './stryker.config.mjs';

const { tap: _tap, ...rest } = base;

export default {
  ...rest,
  plugins: ['@stryker-mutator/vitest-runner', '@stryker-mutator/typescript-checker'],
  testRunner: 'vitest',
  vitest: { configFile: 'vitest.mutation.config.mts', related: false },
};
