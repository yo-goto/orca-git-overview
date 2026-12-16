// The parts of docs/anatomy.md that need no browser: reading the glossary, placing the numbers, writing the page.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { FIGURES, PANEL_WIDTH, type Figure, type Part } from './anatomy-parts.ts';

export const GUTTER = 64;
const RADIUS = 13;
const STEP = RADIUS * 2 + 4;
const COLOR = '#ff2d95';
// An outline this close around a mark as small as one letter would hide it.
const SMALL = 20;
const PAD = 3;
// What a cut image keeps around its parts, so that the reader still sees where they are.
const CONTEXT = 56;
const MIN_HEIGHT = 200;
/** Device pixels per CSS pixel of the images. */
export const SCALE = 2;

export type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

/** The first sentence of each term under the Screen and Markers headings. */
export const screenTerms = (glossary: string): ReadonlyMap<string, string> => {
  const screen = glossary.slice(glossary.indexOf('\n## Screen'));
  return new Map(
    [...screen.matchAll(/^\*\*(.+)\*\*:\n(.+)$/gm)].map(([, term = '', text = '']) => [
      term,
      /^.*?\.(?=\s|$)/.exec(text)?.[0] ?? text,
    ]),
  );
};

/** Heights for the numbers of one margin, as near to the wanted ones as possible without overlapping. */
export const spread = (wanted: readonly number[], height: number): number[] => {
  const order = wanted.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  const placed: number[] = [];
  let floor = RADIUS;
  for (const [n, { y }] of order.entries()) {
    const ceiling = height - RADIUS - (order.length - 1 - n) * STEP;
    const at = Math.min(Math.max(y, floor), ceiling);
    placed.push(at);
    floor = at + STEP;
  }
  const out: number[] = [];
  for (const [n, { i }] of order.entries()) out[i] = placed[n] ?? 0;
  return out;
};

export type Marked = { readonly part: Part; readonly rect: Rect };

const outline = ({ edge }: Part, rect: Rect): Rect => {
  if (edge === 'left') return { x: rect.x - PAD, y: rect.y, width: PAD * 2, height: rect.height };
  if (rect.width >= SMALL) return { x: rect.x + 1, y: rect.y + 1, width: rect.width - 2, height: rect.height - 2 };
  return { x: rect.x - PAD, y: rect.y - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 };
};

export type Crop = { readonly top: number; readonly height: number };

/** The band of the panel an image shows. Its height is even, so that centering it lands on whole pixels. */
export const cropOf = (rects: readonly Rect[], height: number): Crop => {
  const first = Math.min(...rects.map((r) => r.y)) - CONTEXT;
  const last = Math.max(...rects.map((r) => r.y + r.height)) + CONTEXT;
  const size = Math.min(2 * Math.ceil(Math.max(last - first, MIN_HEIGHT) / 2), height);
  const centered = Math.round((first + last - size) / 2);
  return { top: Math.min(Math.max(centered, 0), height - size), height: size };
};

const anchorY = (rect: Rect) => rect.y + Math.min(rect.height / 2, STEP);

export const overlaySvg = (marked: readonly Marked[], height: number): string => {
  const width = PANEL_WIDTH + GUTTER * 2;
  const heights = new Map<number, number>();
  for (const side of ['left', 'right'] as const) {
    const mine = marked.map((m, i) => ({ ...m, i })).filter((m) => m.part.side === side);
    const placed = spread(
      mine.map((m) => anchorY(m.rect)),
      height,
    );
    for (const [n, y] of placed.entries()) heights.set(mine[n]?.i ?? 0, y);
  }
  const shapes = marked.map(({ part, rect }, i) => {
    const left = part.side === 'left';
    const box = outline(part, rect);
    const x = GUTTER + box.x;
    const cx = left ? GUTTER / 2 : width - GUTTER / 2;
    const cy = heights.get(i) ?? 0;
    const endX = left ? x : x + box.width;
    const endY = anchorY(rect);
    const startX = cx + (left ? RADIUS : -RADIUS);
    const elbow = left ? GUTTER - 4 : width - GUTTER + 4;
    return [
      `<rect x="${x}" y="${box.y}" width="${box.width}" height="${box.height}" rx="3" fill="none" stroke="${COLOR}" stroke-width="2"/>`,
      `<polyline points="${startX},${cy} ${elbow},${cy} ${endX},${endY}" fill="none" stroke="${COLOR}" stroke-width="1.5"/>`,
      `<circle cx="${cx}" cy="${cy}" r="${RADIUS}" fill="${COLOR}"/>`,
      `<text x="${cx}" y="${cy + 5}" text-anchor="middle" font-family="Helvetica Neue, Helvetica, Arial" font-size="14" font-weight="700" fill="#fff">${i + 1}</text>`,
    ].join('');
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${shapes.join('')}</svg>`;
};

const cell = (s: string) => s.replaceAll('|', '\\|');

const section = (figure: Figure, terms: ReadonlyMap<string, string>): string =>
  [
    `## ${figure.title}`,
    '',
    // The images have more pixels than they are shown at.
    `<img src="anatomy/${figure.name}.png" width="${PANEL_WIDTH + GUTTER * 2}" alt="${figure.title}">`,
    '',
    '| # | Term | Meaning |',
    '| --- | --- | --- |',
    ...figure.parts.map(({ term }, i) => `| ${i + 1} | **${term}** | ${cell(terms.get(term) ?? '')} |`),
    '',
  ].join('\n');

export const markdown = (terms: ReadonlyMap<string, string>, stamp: string): string =>
  [
    `<!-- Generated by tools/preview/anatomy.mjs. Do not edit. source: ${stamp} -->`,
    '',
    '# Anatomy of the panel',
    '',
    'Which part of the panel each word of [GLOSSARY.md](../GLOSSARY.md) means. The data in the images is made up.',
    '',
    ...FIGURES.map((f) => section(f, terms)),
  ].join('\n');

const INPUT_DIRS = ['src/panel', 'src/dom'];
const INPUT_FILES = [
  'anatomy-measure',
  'anatomy-parts',
  'anatomy-page',
  'entry',
  'fake-orca',
  'fixtures',
  'host',
  'theme',
].map((name) => `tools/preview/${name}.ts`);

/** A hash of what the images are drawn from. */
export const sourceStamp = (root: string): string => {
  const files = [
    ...INPUT_DIRS.flatMap((dir) =>
      readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
        .filter((f) => f.endsWith('.ts'))
        .map((f) => `${dir}/${f}`),
    ),
    ...INPUT_FILES,
  ].sort();
  const hash = createHash('sha256');
  for (const file of files) hash.update(`${file}\0${readFileSync(join(root, file), 'utf8')}\0`);
  return hash.digest('hex');
};
