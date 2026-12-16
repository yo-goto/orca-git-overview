// Writes docs/anatomy.md and its numbered images from the preview's made-up data. Needs node_modules (rolldown).
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import './build.mjs';

import { chrome, flags, limit, run } from '../brand/chrome.mjs';

import { cropOf, GUTTER, markdown, overlaySvg, SCALE, screenTerms, sourceStamp } from './anatomy-page.ts';
import { FIGURES, PANEL_WIDTH } from './anatomy-parts.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const out = join(root, 'tools/preview/out');
const work = mkdtempSync(join(tmpdir(), 'anatomy-'));
// Chrome has a minimum window size; a narrower image is cut out of the middle of it.
const WINDOW_MIN = 800;

const render = async (figure) => {
  const { name, scenario, height, parts } = figure;
  const width = PANEL_WIDTH + GUTTER * 2;
  const src = `panel.html?s=${scenario}&theme=dark&anatomy=${name}`;
  const page = join(out, `anatomy-${name}.html`);
  const viewOf = (crop) => ({ width: Math.max(width, WINDOW_MIN), height: Math.max(crop.height, WINDOW_MIN) });
  const compose = ({ crop, overlay = '', script = '' }) => {
    const view = viewOf(crop);
    const left = (view.width - width) / 2;
    const top = (view.height - crop.height) / 2;
    writeFileSync(
      page,
      `<!doctype html><meta charset="utf-8"><style>
body { margin:0; width:${view.width}px; height:${view.height}px; overflow:hidden }
.canvas { position:absolute; left:${left}px; top:${top}px; width:${width}px; height:${crop.height}px; overflow:hidden; background:#fff }
iframe { position:absolute; left:${GUTTER}px; top:${-crop.top}px; width:${PANEL_WIDTH}px; height:${height}px; border:0 }
svg { position:absolute; left:0; top:0 }
</style><div class="canvas"><iframe src="${src}"></iframe>${overlay}</div>${script}`,
    );
  };
  const url = pathToFileURL(page).href;
  const args = (crop) => [
    ...flags(work, viewOf(crop)),
    `--force-device-scale-factor=${SCALE}`,
    '--virtual-time-budget=8000',
  ];

  const full = { top: 0, height };
  compose({
    crop: full,
    script: `<script>
addEventListener('message', (e) => {
  const pre = document.createElement('pre');
  pre.id = 'rects';
  pre.hidden = true;
  pre.textContent = e.data;
  document.body.append(pre);
});
</script>`,
  });
  const { stdout } = await run(chrome, [...args(full), '--dump-dom', url], { ...limit, maxBuffer: 1 << 28 });
  const found = /<pre id="rects" hidden="">([\s\S]*?)<\/pre>/.exec(stdout);
  if (!found) throw new Error(`${name}: could not measure the panel`);
  const rects = JSON.parse(found[1]);
  const missing = parts.filter((_, i) => !rects[i]).map((p) => `${p.term} (${p.selector})`);
  if (missing.length) throw new Error(`${name}: not visible: ${missing.join(', ')}`);

  const crop = figure.whole ? full : cropOf(rects, height);
  const marked = parts.map((part, i) => ({ part, rect: { ...rects[i], y: rects[i].y - crop.top } }));
  compose({ crop, overlay: overlaySvg(marked, crop.height) });
  const png = join(out, `anatomy-${name}.png`);
  await run(chrome, [...args(crop), `--screenshot=${png}`, url], limit);
  await run('sips', ['--cropToHeightWidth', `${crop.height * SCALE}`, `${width * SCALE}`, png]);
  return { name, png: readFileSync(png) };
};

try {
  // Nothing is written unless every image renders.
  const images = [];
  for (const figure of FIGURES) images.push(await render(figure));
  // A renamed figure must not leave its old image behind.
  rmSync(join(root, 'docs/anatomy'), { recursive: true, force: true });
  mkdirSync(join(root, 'docs/anatomy'), { recursive: true });
  for (const { name, png } of images) writeFileSync(join(root, `docs/anatomy/${name}.png`), png);
  const terms = screenTerms(readFileSync(join(root, 'GLOSSARY.md'), 'utf8'));
  writeFileSync(join(root, 'docs/anatomy.md'), markdown(terms, sourceStamp(root)));
  console.log(`wrote docs/anatomy.md and ${images.length} images`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
