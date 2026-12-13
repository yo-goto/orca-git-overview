import { defineConfig } from 'vitest/config';

const DECLARATIVE = '/Applications/Orca.app/Contents/Resources/app.asar.unpacked/resources/plugins/declarative';

export default defineConfig({
  resolve: { alias: { 'orca/testing': `${DECLARATIVE}/orca-testing.mjs` } },
  test: { include: ['tests/vitest-exp/**/*.test.ts'], testTimeout: 60000 },
});
