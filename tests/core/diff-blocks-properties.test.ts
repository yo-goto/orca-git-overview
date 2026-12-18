import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { diffSides, foldRows, frontmatterLength, pairBlocks, type Block } from '../../src/core/diff/blocks';
import type { Row } from '../../src/core/diff/diff';

const source = fc.constantFrom('# h', '# i', 'a', 'b', 'c');

// One line per block; an edit script keeps, deletes or inserts lines, as git's full-context diff does.
const scripts = fc.array(fc.record({ mark: fc.constantFrom(' ', '-', '+'), source }), { maxLength: 30 });

type Edit = {
  readonly mark: string;
  readonly source: string;
};

const versions = (script: readonly Edit[]) => {
  const before: Block[] = [];
  const after: Block[] = [];
  const lines: Row[] = [];
  const add = (list: Block[], text: string): number =>
    list.push({ line: list.length + 1, kind: text.startsWith('#') ? 'heading' : 'paragraph', source: text });
  for (const { mark, source: text } of script) {
    const oldNo = mark === '+' ? undefined : add(before, text);
    const newNo = mark === '-' ? undefined : add(after, text);
    const kind = mark === ' ' ? 'ctx' : mark === '-' ? 'del' : 'add';
    lines.push({ kind, oldNo, newNo, oldText: text, newText: text });
  }
  return { before, after, lines };
};

test('invariant: rendered-blocks-complete: every block of both versions appears once and in order', () => {
  fc.assert(
    fc.property(scripts, (script) => {
      const { before, after, lines } = versions(script);
      const rows = pairBlocks({ before, after }, lines);
      assert.deepEqual(
        rows.flatMap((r) => (r.type === 'added' ? [] : [r.before])),
        before,
      );
      assert.deepEqual(
        rows.flatMap((r) => (r.type === 'removed' ? [] : [r.after])),
        after,
      );
      for (const r of rows) {
        if (r.type === 'same') assert.equal(r.before.source, r.after.source);
        if (r.type === 'changed') assert.notEqual(r.before.source, r.after.source);
      }
    }),
  );
});

test('invariant: rendered-folds-keep-changes: folding drops nothing and never hides a change', () => {
  fc.assert(
    fc.property(scripts, (script) => {
      const { before, after, lines } = versions(script);
      const rows = pairBlocks({ before, after }, lines);
      const segments = foldRows(rows);
      assert.deepEqual(
        segments.flatMap((s) => s.rows),
        rows,
      );
      for (const s of segments) if (s.folded) assert.ok(s.rows.every((r) => r.type === 'same'));
    }),
  );
});

test('invariant: rendered-sides-rebuild-versions: each side joins the lines of its version', () => {
  fc.assert(
    fc.property(scripts, (script) => {
      const { before, after, lines } = versions(script);
      const joined = (list: readonly Block[]) => (list.length === 0 ? undefined : list.map((b) => b.source).join('\n'));
      assert.deepEqual(diffSides(lines), { before: joined(before), after: joined(after) });
    }),
  );
});

test('invariant: rendered-frontmatter-is-closed: a length is 0 or ends on the closing fence', () => {
  fc.assert(
    fc.property(fc.array(fc.constantFrom('---', 'a', ''), { maxLength: 8 }), (lines) => {
      const n = frontmatterLength(lines);
      if (n === 0) return;
      assert.equal(lines[0], '---');
      assert.equal(lines[n - 1], '---');
      assert.ok(!lines.slice(1, n - 1).includes('---'));
    }),
  );
});
