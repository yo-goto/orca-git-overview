import { Worker } from 'node:worker_threads';
import { afterAll } from 'vitest';

// testTimeout cannot interrupt a test that never yields, so another thread kills the file's process.
const seconds = Number(process.env.TEST_FILE_TIMEOUT ?? 120);
const watchdog = new Worker(
  `const { writeSync } = require('node:fs');
  const { workerData } = require('node:worker_threads');
  setTimeout(() => {
    writeSync(2, 'watchdog: killed a test file after ' + workerData + 's' + require('node:os').EOL);
    process.kill(process.pid, 'SIGKILL');
  }, workerData * 1000);`,
  { eval: true, execArgv: [], workerData: seconds },
);
watchdog.unref();
afterAll(async () => {
  await watchdog.terminate();
});
