import fc from 'fast-check';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';

import {
  cropOf,
  GUTTER,
  markdown,
  overlaySvg,
  screenTerms,
  sourceStamp,
  spread,
} from '../../tools/preview/anatomy-page';
import { EXCLUDED, FIGURES } from '../../tools/preview/anatomy-parts';

const ROOT = join(import.meta.dirname, '..', '..');
const REGENERATE = 'run nu scripts/preview.nu <worktree> --anatomy';
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');
const terms = screenTerms(read('GLOSSARY.md'));

test('anatomy: every screen and marker term is annotated or excluded', () => {
  const annotated = FIGURES.flatMap((f) => f.parts.map((p) => p.term));
  assert.deepEqual(
    [...terms.keys()].filter((term) => !annotated.includes(term) && !(term in EXCLUDED)),
    [],
    'add them to tools/preview/anatomy-parts.ts',
  );
  assert.deepEqual(
    [...annotated, ...Object.keys(EXCLUDED)].filter((term) => !terms.has(term)),
    [],
    'not in GLOSSARY.md',
  );
});

test('anatomy: the images are generated from the current sources', () => {
  assert.equal(read('docs/anatomy.md'), markdown(terms, sourceStamp(ROOT)), REGENERATE);
  for (const { name } of FIGURES) assert.ok(existsSync(join(ROOT, `docs/anatomy/${name}.png`)), REGENERATE);
});

test('anatomy: the meaning of a term is its first sentence under Screen and Markers', () => {
  const glossary = '**Repo**:\nA directory.\n\n## Screen\n\n**Pane**:\nA part (e.g. this). More.\n_Avoid_: area\n';
  assert.deepEqual([...screenTerms(glossary)], [['Pane', 'A part (e.g.']]);
  assert.deepEqual([...screenTerms('\n## Screen\n\n**Row**:\nOne `a.b` line. Two.\n')], [['Row', 'One `a.b` line.']]);
});

test('anatomy: the numbers of one margin move apart and stay inside the image', () => {
  assert.deepEqual(spread([100, 105, 300], 400), [100, 130, 300]);
  assert.deepEqual(spread([399, 398], 400), [387, 357]);
});

test('anatomy: placed numbers never overlap or leave the image', () => {
  fc.assert(
    fc.property(fc.array(fc.integer({ min: -50, max: 900 }), { maxLength: 12 }), (wanted) => {
      const placed = spread(wanted, 600);
      assert.equal(placed.length, wanted.length);
      const sorted = [...placed].sort((a, b) => a - b);
      assert.ok(sorted.every((y, i) => y >= 13 && y <= 587 && (i === 0 || y - (sorted[i - 1] ?? 0) >= 30)));
    }),
  );
});

test('anatomy: a part is numbered in its margin, in the order of the table', () => {
  const rect = { x: 10, y: 50, width: 100, height: 20 };
  const svg = overlaySvg(
    [
      { part: { term: 'Row', selector: '.row', side: 'right' }, rect },
      { part: { term: 'Pane', selector: '.pane', side: 'left' }, rect },
    ],
    200,
  );
  const circles = [...svg.matchAll(/<circle cx="(\d+)"/g)].map((m) => Number(m[1]));
  assert.ok((circles[0] ?? 0) > GUTTER + 380 && (circles[1] ?? GUTTER) < GUTTER);
});

test('anatomy: a cut image holds its parts with room around them, inside the panel', () => {
  const band = (y: number, height: number) => ({ x: 0, y, width: 10, height });
  assert.deepEqual(cropOf([band(300, 20), band(500, 20)], 760), { top: 244, height: 332 });
  assert.deepEqual(cropOf([band(10, 20)], 760), { top: 0, height: 200 });
  assert.deepEqual(cropOf([band(740, 20)], 760), { top: 560, height: 200 });
});

test('anatomy: a cut never loses a part and lands on whole pixels', () => {
  const rect = fc
    .tuple(fc.integer({ min: 0, max: 759 }), fc.integer({ min: 1, max: 760 }))
    .map(([y, h]) => ({ x: 0, y, width: 10, height: Math.min(h, 760 - y) }));
  fc.assert(
    fc.property(fc.array(rect, { minLength: 1, maxLength: 6 }), (rects) => {
      const { top, height } = cropOf(rects, 760);
      assert.equal(height % 2, 0);
      assert.ok(top >= 0 && top + height <= 760);
      assert.ok(rects.every((r) => r.y >= top && r.y + r.height <= top + height));
    }),
  );
});
