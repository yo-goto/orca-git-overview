import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { RepoStatus } from '../../src/protocol/protocol';

import { folderGroupRepos, repoTree } from '../../src/core/repo/repotree';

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
