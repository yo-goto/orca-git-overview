import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs, promisify } from 'node:util';

import { SCENARIOS } from './fixtures.ts';

const run = promisify(execFile);
const { values } = parseArgs({
  options: {
    out: { type: 'string', default: 'tools/preview/out/capture' },
    styles: { type: 'boolean', default: false },
    width: { type: 'string', default: '380' },
    height: { type: 'string', default: '900' },
    only: { type: 'string' },
  },
});

const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const page = pathToFileURL(fileURLToPath(new URL('./out/frame.html', import.meta.url))).href;
const { width, height } = values;
const limit = { timeout: 30_000, killSignal: 'SIGKILL' };
const names = values.only ? values.only.split(',') : Object.keys(SCENARIOS);
const unknown = names.filter((n) => !(n in SCENARIOS));
if (unknown.length) throw new Error(`unknown scenario: ${unknown.join(', ')}`);
const out = resolve(values.out);
mkdirSync(out, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'panel-preview-'));

const capture = async (name, theme) => {
  const base = [
    '--headless',
    '--disable-gpu',
    '--no-first-run',
    `--user-data-dir=${profile}`,
    `--window-size=${Math.max(Number(width), 800)},${height}`,
    '--virtual-time-budget=4000',
  ];
  const url = `${page}?s=${name}&theme=${theme}&w=${width}&h=${height}`;
  if (values.styles) {
    const { stdout } = await run(chrome, [...base, '--dump-dom', `${url}&dump`], { ...limit, maxBuffer: 1 << 28 });
    const m = /<pre id="dump" hidden="">([\s\S]*?)<\/pre>/.exec(stdout);
    if (!m) throw new Error(`${name}/${theme}: no style dump`);
    const json = m[1]
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replaceAll('&quot;', '"')
      .replaceAll('&amp;', '&');
    writeFileSync(join(out, `${name}-${theme}.json`), json + '\n');
  } else {
    const png = join(out, `${name}-${theme}.png`);
    await run(chrome, [...base, '--hide-scrollbars', `--screenshot=${png}`, url], limit);
    await run('sips', ['--cropToHeightWidth', height, width, png]);
  }
};

try {
  for (const name of names) for (const theme of ['dark', 'light']) await capture(name, theme);
  console.log(`wrote ${values.styles ? 'styles' : 'screenshots'} to ${out}`);
} finally {
  rmSync(profile, { recursive: true, force: true });
}
