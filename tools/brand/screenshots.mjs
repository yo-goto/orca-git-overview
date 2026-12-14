// Renders the store screenshots from the preview's made-up data. Needs node_modules (rolldown).
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import '../preview/build.mjs';

import { CANVAS, layoutProblems, pngSize, stampOf, withStamp } from './brand.ts';
import { chrome, flags, limit, run } from './chrome.mjs';
import { SHOTS, shotHtml, shotSrc } from './shots.ts';

const root = (p) => fileURLToPath(new URL(`../../${p}`, import.meta.url));
const out = pathToFileURL(root('tools/preview/out/')).href;
const work = mkdtempSync(join(tmpdir(), 'shots-'));

const dumpDom = async (url) => {
  const args = [...flags(work, CANVAS), '--virtual-time-budget=4000', '--dump-dom', url];
  return (await run(chrome, args, { ...limit, maxBuffer: 1 << 28 })).stdout;
};

const render = async (shot) => {
  // The page in the frame is another origin for the composed page, so it is checked on its own.
  const drawn = (await dumpDom(out + shotSrc(shot))).replace(/<script[\s\S]*?<\/script>/g, '');
  if (!drawn.includes(shot.expect)) throw new Error(`${shot.scenario}: "${shot.expect}" was not drawn`);

  const html = shotHtml(shot);
  const page = root(`tools/preview/out/${shot.scenario}.html`);
  writeFileSync(
    page,
    `${html}<script>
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
  const url = pathToFileURL(page).href;
  const dump = /<pre id="boxes" hidden="">([\s\S]*?)<\/pre>/.exec(await dumpDom(url));
  if (!dump) throw new Error(`${shot.scenario}: could not measure the layout`);
  const problems = layoutProblems(JSON.parse(dump[1]), CANVAS);
  if (problems.length) throw new Error(`${shot.scenario}: ${problems.join(', ')}`);

  const shotFile = join(work, `${shot.scenario}.png`);
  await run(chrome, [...flags(work, CANVAS), '--virtual-time-budget=4000', `--screenshot=${shotFile}`, url], limit);
  const png = readFileSync(shotFile);
  const size = pngSize(png);
  if (size.width !== CANVAS.width || size.height !== CANVAS.height) throw new Error(`${shot.path}: wrong size`);
  return { path: shot.path, png: withStamp(png, stampOf(html)) };
};

try {
  // Nothing is written unless every image renders.
  const images = [];
  for (const shot of SHOTS) images.push(await render(shot));
  for (const { path, png } of images) {
    writeFileSync(root(path), png);
    console.log(`wrote ${path}`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
