import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { allFiles, buildTree, childDirs, emptyDirs, subtree, type TreeNode } from '../../src/core/repo/filetree';

type File = { readonly path: string };

// Few distinct names, so files share folders and chains of single folders appear
const segment = fc.constantFrom('a', 'b', 'c', 'src', 'é', 'a b', '.git', 'x.ts');
const dirPath = fc.array(segment, { minLength: 1, maxLength: 4 }).map((s) => s.join('/'));
const fileList = fc
  .uniqueArray(dirPath, { maxLength: 12 })
  .map((paths): readonly File[] => paths.map((path) => ({ path })));

const nodeAt = <T>(root: TreeNode<T>, dir: string): TreeNode<T> | undefined =>
  dir === '' ? root : dir.split('/').reduce<TreeNode<T> | undefined>((n, part) => n?.dirs.get(part), root);

const dirname = (path: string) => path.split('/').slice(0, -1).join('/');

test('invariant: filetree-every-file-once-in-its-folder: buildTree: every file sits once, in the folder of its path', () => {
  fc.assert(
    fc.property(fileList, (files) => {
      const tree = buildTree(files);
      assert.equal(allFiles(tree).length, files.length);
      for (const f of files) assert.ok(nodeAt(tree, dirname(f.path))?.files.includes(f) === true);
    }),
  );
});

test('invariant: filetree-extra-folder-adds-no-file: buildTree: an extra folder adds no file, and is reachable', () => {
  fc.assert(
    fc.property(fileList, fc.array(dirPath, { maxLength: 4 }), (files, dirs) => {
      const tree = buildTree(
        files,
        dirs.map((d) => d + '/'),
      );
      assert.deepEqual(new Set(allFiles(tree)), new Set(files));
      for (const d of dirs) assert.ok(nodeAt(tree, d) !== undefined);
    }),
  );
});

test('invariant: filetree-child-dirs-sorted-merged-lossless: childDirs: sorted, chains of single folders merged, and no file lost', () => {
  fc.assert(
    fc.property(fileList, (files) => {
      const visit = (node: TreeNode<File>): void => {
        const children = childDirs(node);
        const names = children.map((c) => c.name);
        assert.deepEqual(
          names.map((n) => n.split('/')[0]),
          [...node.dirs.keys()].sort((a, b) => a.localeCompare(b)),
        );
        assert.deepEqual(
          new Set([...node.files, ...children.flatMap((c) => allFiles(c.node))]),
          new Set(allFiles(node)),
        );
        for (const c of children) {
          assert.ok(c.node.files.length > 0 || c.node.dirs.size !== 1, `${c.name} could merge further`);
          visit(c.node);
        }
      };
      visit(buildTree(files));
    }),
  );
});

test('invariant: filetree-subtree-holds-files-below: subtree: holds exactly the files below the folder', () => {
  fc.assert(
    fc.property(fileList, dirPath, (files, dir) => {
      const below = files.filter((f) => f.path.startsWith(dir + '/'));
      assert.deepEqual(new Set(allFiles(subtree(files, dir + '/'))), new Set(below));
    }),
  );
});

test('invariant: filetree-empty-dirs-have-no-listed-path-below: emptyDirs: the untracked folders with no listed path below them', () => {
  fc.assert(
    fc.property(
      fc.array(
        fc.oneof(
          dirPath,
          dirPath.map((d) => d + '/'),
        ),
        { maxLength: 6 },
      ),
      fc.array(dirPath, { maxLength: 8 }),
      (untracked, paths) => {
        const result = emptyDirs(untracked, paths);
        for (const d of untracked) {
          const empty = d.endsWith('/') && paths.every((p) => !p.startsWith(d));
          assert.equal(result.includes(d), empty, d);
        }
        assert.ok(result.every((d) => untracked.includes(d)));
      },
    ),
  );
});
