import assert from 'node:assert/strict';
import { test } from 'vitest';

import { parseLayout, parseSplitMinWidth, parseUnified, resolveMode } from '../../src/core/diff/diff';
import { layoutGraph } from '../../src/core/graph/layout';

const c = (hash: string, ...parents: string[]) => ({ hash, parents });

test('layoutGraph: linear history = a single lane', () => {
  const l = layoutGraph([c('c', 'b'), c('b', 'a'), c('a')], 'c');
  assert.deepEqual(
    l.nodes.map((n) => n.cx),
    [12, 12, 12],
  );
  assert.equal(l.nodes[0]!.current, true);
  assert.equal(l.height, 72);
});

test('layoutGraph: a diamond merge uses two lanes and closes again', () => {
  const l = layoutGraph([c('m', 'a', 'b'), c('a', 'r'), c('b', 'r'), c('r')], 'm');
  assert.deepEqual(
    l.nodes.map((n) => (n.cx - 12) / 16),
    [0, 0, 1, 0],
  );
  assert.ok(
    l.paths.some((p) => p.d.includes('C')),
    'servono curve per i cambi di corsia',
  );
});

test('layoutGraph: the "uncommitted" row is dashed', () => {
  const l = layoutGraph([{ hash: 'U', parents: ['h'], uncommitted: true }, c('h')], 'h');
  assert.equal(l.nodes[0]!.committed, false);
  assert.ok(l.paths.some((p) => !p.committed));
});

test('layoutGraph: a parent beyond the page does not break the layout', () => {
  const l = layoutGraph([c('b', 'missing'), c('a', 'missing')], undefined);
  assert.equal(l.nodes.length, 2);
});

test('parseUnified: rows, counters and binaries', () => {
  const diff = ['diff --git a/x b/x', '--- a/x', '+++ b/x', '@@ -1,3 +1,3 @@', ' uno', '-due', '+DUE', ' tre'].join(
    '\n',
  );
  const r = parseUnified(diff);
  assert.deepEqual([r.added, r.deleted, r.binary], [1, 1, false]);
  assert.deepEqual(
    r.rows.map((x) => x.kind),
    ['ctx', 'mod', 'ctx'],
  );
  assert.equal(parseUnified('Binary files a/x and b/x differ').binary, true);
});

test('diff layout: unknown values fall back to auto, auto follows the width', () => {
  assert.equal(parseLayout('unified'), 'unified');
  assert.equal(parseLayout(undefined), 'auto');
  assert.equal(parseLayout('wide'), 'auto');
  assert.equal(resolveMode('auto', 1200), 'split');
  assert.equal(resolveMode('auto', 500), 'unified');
  assert.equal(resolveMode('split', 300), 'split');
  assert.equal(resolveMode('unified', 1600), 'unified');
  assert.equal(resolveMode('auto', 700, 600), 'split');
  assert.equal(resolveMode('auto', 700, 1000), 'unified');
});

test('parseSplitMinWidth: clamps integers, falls back to the default', () => {
  assert.equal(parseSplitMinWidth(1000), 1000);
  assert.equal(parseSplitMinWidth(50), 200);
  assert.equal(parseSplitMinWidth(99999), 4000);
  assert.equal(parseSplitMinWidth(undefined), 800);
  assert.equal(parseSplitMinWidth(''), 800);
  assert.equal(parseSplitMinWidth(12.5), 800);
});
