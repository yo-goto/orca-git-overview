import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { RepoStatus } from '../../src/protocol/protocol';

import { folderGroupRepos, repoTree, type FolderGroup, type RepoNode } from '../../src/core/repo/repotree';

// Few folder names, so that repos often share folders, also with a repo next to a single subfolder
const name = fc.array(fc.constantFrom('a', 'b', 'c'), { minLength: 1, maxLength: 4 }).map((parts) => parts.join('/'));
const repos = fc
  .array(name)
  .map((names) => names.map((n, i): RepoStatus => ({ name: n, path: `/w/${i}`, error: 'e' })));

const byPath = (list: readonly RepoStatus[]) => [...list].sort((a, b) => a.path.localeCompare(b.path));

test('invariant: repotree-holds-every-repo-once: repoTree: the tree holds every repo exactly once', () => {
  fc.assert(
    fc.property(repos, (list) => {
      assert.deepEqual(byPath(folderGroupRepos(repoTree(list))), byPath(list));
    }),
  );
});

// Every repo lies where its name says, so containment of names is containment of folders
const placed = fc
  .uniqueArray(name)
  .map((names) => names.map((n): RepoStatus => ({ name: n, path: `/w/${n}`, error: 'e' })));

const nodes = (g: FolderGroup): readonly RepoNode[] => [
  ...g.repos.flatMap((n) => [n, ...nodes(n.nested)]),
  ...g.folderGroups.flatMap(nodes),
];

test('invariant: repotree-nests-inside-parents: repoTree: the repos under a repo are exactly those inside its folder', () => {
  fc.assert(
    fc.property(placed, (list) => {
      for (const { repo, nested } of nodes(repoTree(list))) {
        const inside = list.filter((r) => r.path.startsWith(`${repo.path}/`));
        assert.deepEqual(byPath(folderGroupRepos(nested)), byPath(inside));
      }
    }),
  );
});
