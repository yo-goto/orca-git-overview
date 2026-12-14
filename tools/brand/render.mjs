// Renders the cover and the icons with headless Chrome, after checking the cover's layout.
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

import { CANVAS, coverSvg, iconSvg, layoutProblems, pngSize, stampOf, tabIconSvg, withStamp } from './brand.ts';

const run = promisify(execFile);
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const root = (p) => fileURLToPath(new URL(`../../${p}`, import.meta.url));
const manifest = JSON.parse(readFileSync(root('orca-plugin.json'), 'utf8'));
const work = mkdtempSync(join(tmpdir(), 'brand-'));
const limit = { timeout: 30_000, killSignal: 'SIGKILL' };
const targets = [
  { path: manifest.cover.path, svg: coverSvg(manifest.name), size: CANVAS, checkLayout: true },
  { path: manifest.icon, svg: iconSvg(), size: { width: 512, height: 512 } },
  { path: manifest.contributes.customEditors[0].icon, svg: tabIconSvg(), size: { width: 128, height: 128 } },
];

// Chrome has a minimum window size. Small images are centered in it, because sips crops around the center.
const WINDOW_MIN = 800;

const render = async ({ path, svg, size, checkLayout = false }) => {
  const page = join(work, 'page.html');
  const view = { width: Math.max(size.width, WINDOW_MIN), height: Math.max(size.height, WINDOW_MIN) };
  const offset = `left:${(view.width - size.width) / 2}px;top:${(view.height - size.height) / 2}px`;
  writeFileSync(
    page,
    `<!doctype html><meta charset="utf-8"><style>body{margin:0}svg{display:block;position:absolute;${offset}}</style>${svg}
<script>
const boxes = [...document.querySelectorAll('[data-box]')].map((el) => {
  const { x, y, width, height } = el.getBoundingClientRect();
  return { name: el.dataset.box, x, y, width, height };
});
const pre = document.createElement('pre');
pre.id = 'boxes';
pre.hidden = true;
pre.textContent = JSON.stringify(boxes);
document.body.append(pre);
</script>`,
  );
  const base = [
    '--headless',
    '--disable-gpu',
    '--no-first-run',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    '--default-background-color=00000000',
    `--user-data-dir=${join(work, 'profile')}`,
    `--window-size=${view.width},${view.height}`,
  ];
  const url = pathToFileURL(page).href;

  if (checkLayout) {
    const { stdout } = await run(chrome, [...base, '--dump-dom', url], limit);
    const dump = /<pre id="boxes" hidden="">([\s\S]*?)<\/pre>/.exec(stdout);
    if (!dump) throw new Error('could not measure the layout');
    const problems = layoutProblems(JSON.parse(dump[1]), size);
    if (problems.length) throw new Error(`layout: ${problems.join(', ')}`);
  }

  const shot = join(work, 'shot.png');
  await run(chrome, [...base, `--screenshot=${shot}`, url], limit);
  await run('sips', ['--cropToHeightWidth', `${size.height}`, `${size.width}`, shot]);
  const png = readFileSync(shot);
  const actual = pngSize(png);
  if (actual.width !== size.width || actual.height !== size.height) throw new Error(`${path}: wrong size`);
  return { path, png: withStamp(png, stampOf(svg)) };
};

try {
  // Nothing is written unless every image renders.
  const images = [];
  for (const target of targets) images.push(await render(target));
  for (const { path, png } of images) {
    writeFileSync(root(path), png);
    console.log(`wrote ${path}`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
