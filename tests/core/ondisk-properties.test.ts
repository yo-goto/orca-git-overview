import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { explorerFiles, onDisk } from '../../src/core/repo/explorer';

const path = fc.constantFrom('a', 'd/a', 'd/b', 'd/e/a', 'f/a');
const change = fc.record({
  path,
  changeGroup: fc.constantFrom('staged' as const, 'unstaged' as const, 'untracked' as const),
  statusLetter: fc.constantFrom('M', 'D', 'A', '?'),
});

test('invariant: on-disk: a file is on disk exactly when the Explorer lists it, a folder when it holds one', () => {
  fc.assert(
    fc.property(fc.array(path), fc.array(change), (paths, changes) => {
      const tree = { paths, dirs: [], total: paths.length };
      const listed = explorerFiles(paths, changes).map((f) => f.path);
      for (const p of paths) assert.equal(onDisk(p, tree, changes), listed.includes(p));
      const known = explorerFiles([...paths, ...changes.map((c) => c.path)], changes);
      assert.equal(
        onDisk('d/', tree, changes),
        known.some((f) => f.path.startsWith('d/')),
      );
    }),
  );
});
