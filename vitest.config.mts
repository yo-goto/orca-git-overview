import { defineConfig } from 'vitest/config';

// The test kit ships inside the Orca app.
const orcaTesting =
  '/Applications/Orca.app/Contents/Resources/app.asar.unpacked/resources/plugins/declarative/orca-testing.mjs';

export default defineConfig({
  resolve: { alias: { 'orca/testing': orcaTesting } },
  test: {
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/setup-watchdog.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
