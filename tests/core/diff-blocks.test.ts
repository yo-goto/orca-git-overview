import assert from 'node:assert/strict';
import { test } from 'vitest';

import {
  diffSides,
  foldRows,
  frontmatterLength,
  isMarkdownPath,
  pairBlocks,
  type Block,
  type BlockRow,
} from '../../src/core/diff/blocks';
import { parseUnified } from '../../src/core/diff/diff';

const blocks = (...sources: string[]): Block[] =>
  sources.map((source, i) => ({ line: i + 1, kind: source.startsWith('#') ? 'heading' : 'paragraph', source }));

const lines = (body: string[]) => parseUnified(['@@ -1 +1 @@', ...body].join('\n')).rows;

const label = (r: BlockRow<Block>): string => {
  if (r.type === 'added') return `+${r.after.source}`;
  if (r.type === 'removed') return `-${r.before.source}`;
  return r.type === 'same' ? r.after.source : `${r.before.source}>${r.after.source}`;
};

test('rendered blocks: pairs a rewritten block and marks inserted and deleted ones', () => {
  const rows = pairBlocks(
    { before: blocks('a', 'b', 'c', 'd'), after: blocks('a', 'B', 'c', '# new') },
    lines([' a', '-b', '+B', ' c', '-d', '+# new']),
  );
  assert.deepEqual(rows.map(label), ['a', 'b>B', 'c', '-d', '+# new']);
});

test('rendered blocks: a block git moved within a gap but left as it was is not marked', () => {
  const rows = pairBlocks({ before: blocks('a'), after: blocks('a') }, lines(['-a', '+a']));
  assert.deepEqual(
    rows.map((r) => r.type),
    ['same'],
  );
});

const folds = (before: Block[], after: Block[], body: string[]) =>
  foldRows(pairBlocks({ before, after }, lines(body))).map((s) => ({ folded: s.folded, rows: s.rows.map(label) }));

test('rendered blocks: folds unchanged blocks except one around a change and the heading above it', () => {
  const before = ['# h', 'a', 'b', 'c', 'd', 'e', 'f'];
  const after = ['# h', 'a', 'b', 'c', 'D', 'e', 'f'];
  const body = [' # h', ' a', ' b', ' c', '-d', '+D', ' e', ' f'];
  assert.deepEqual(folds(blocks(...before), blocks(...after), body), [
    { folded: false, rows: ['# h'] },
    { folded: true, rows: ['a', 'b'] },
    { folded: false, rows: ['c', 'd>D', 'e'] },
    { folded: true, rows: ['f'] },
  ]);
});

test('rendered blocks: keeps the old heading above a change under an added or removed heading', () => {
  const shown = (before: string[], after: string[], body: string[]) =>
    folds(blocks(...before), blocks(...after), body).flatMap((s) => (s.folded ? [] : s.rows));
  const added = [' # kept', ' a', ' b', '+# new', ' c', ' d', '-e', '+E'];
  assert.ok(
    shown(['# kept', 'a', 'b', 'c', 'd', 'e'], ['# kept', 'a', 'b', '# new', 'c', 'd', 'E'], added).includes('# kept'),
  );
  const removed = [' # kept', ' a', ' b', '-# gone', ' c', ' d', '-e', '+E'];
  assert.ok(
    shown(['# kept', 'a', 'b', '# gone', 'c', 'd', 'e'], ['# kept', 'a', 'b', 'c', 'd', 'E'], removed).includes(
      '# kept',
    ),
  );
});

test('rendered blocks: the unchanged blocks of the text diff stay paired after an insertion', () => {
  const rows = pairBlocks({ before: blocks('a', 'b'), after: blocks('new', 'a', 'b') }, lines(['+new', ' a', ' b']));
  assert.deepEqual(rows.map(label), ['+new', 'a', 'b']);
});

test('rendered blocks: a block whose first line is unchanged but whose later lines differ is changed', () => {
  const block = (source: string): Block[] => [{ line: 1, kind: 'paragraph', source }];
  const rows = pairBlocks({ before: block('x\ny'), after: block('x\nz') }, lines([' x', '-y', '+z']));
  assert.deepEqual(rows.map(label), ['x\ny>x\nz']);
});

test('rendered blocks: only .md and .markdown files are markdown', () => {
  assert.deepEqual(['a.md', 'b.MARKDOWN', 'c.mdx', 'md', 'd.md.ts'].map(isMarkdownPath), [
    true,
    true,
    false,
    false,
    false,
  ]);
});

test('rendered blocks: rebuilds both versions from the diff and reports a missing side', () => {
  assert.deepEqual(diffSides(lines([' a', '-b', '+B'])), { before: 'a\nb', after: 'a\nB' });
  assert.deepEqual(diffSides(lines(['+a'])), { before: undefined, after: 'a' });
});

test('rendered blocks: measures the frontmatter only when it is at the top and closed', () => {
  assert.equal(frontmatterLength(['---\r', 'a: 1', '---\r', 'x']), 3);
  assert.equal(frontmatterLength(['x', '---', 'a', '---']), 0);
  assert.equal(frontmatterLength(['---', 'a: 1']), 0);
});
