import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { root: import.meta.dirname, include: ['hang.ts'], setupFiles: ['../../setup-watchdog.ts'] },
});
