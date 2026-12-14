import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';

export const run = promisify(execFile);
export const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const limit = { timeout: 30_000, killSignal: 'SIGKILL' };

export const flags = (work, { width, height }) => [
  '--headless',
  '--disable-gpu',
  '--no-first-run',
  '--hide-scrollbars',
  '--force-device-scale-factor=1',
  `--user-data-dir=${join(work, 'profile')}`,
  `--window-size=${width},${height}`,
];
