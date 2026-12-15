import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { RepoStatus } from '../../src/protocol/protocol';

import { folderGroupRepos, leafName, repoTree, type FolderGroup } from '../../src/core/repo/repotree';

const repo = (name: string, unstaged = 0): RepoStatus => ({
  name,
  path: '/w/' + name,
  branch: 'main',
  detached: false,
  ahead: 0,
  behind: 0,
  staged: 0,
  unstaged,
  untracked: 0,
  conflicts: 0,
  stash: 0,
  lastCommitSubject: '',
  linkedWorktree: false,
});

const shape = (g: FolderGroup): unknown => ({
  name: g.name,
  repos: g.repos.map((r) => r.name),
  folderGroups: g.folderGroups.map(shape),
});

test('repoTree: groups by folder and merges single-child chains', () => {
  const tree = repoTree([
    repo('main', 1),
    repo('sub/a'),
    repo('sub/b', 2),
    repo('sub/z/.wt/x'),
    repo('sub/z/.wt/y', 1),
    repo('sub/z/main'),
    repo('deep/only/one'),
  ]);
  assert.deepEqual(shape(tree), {
    name: '',
    repos: ['main'],
    folderGroups: [
      { name: 'deep/only', repos: ['deep/only/one'], folderGroups: [] },
      {
        name: 'sub',
        repos: ['sub/b', 'sub/a'],
        folderGroups: [
          {
            name: 'z',
            repos: ['sub/z/main'],
            folderGroups: [{ name: '.wt', repos: ['sub/z/.wt/y', 'sub/z/.wt/x'], folderGroups: [] }],
          },
        ],
      },
    ],
  });
  assert.equal(tree.folderGroups[1]!.folderGroups[0]!.path, 'sub/z');
  assert.equal(tree.folderGroups[0]!.path, 'deep/only');
});

test('folderGroupRepos and leafName', () => {
  const tree = repoTree([repo('a/b/c'), repo('a/d'), repo('e')]);
  assert.deepEqual(
    folderGroupRepos(tree.folderGroups[0]!)
      .map((r) => r.name)
      .sort(),
    ['a/b/c', 'a/d'],
  );
  assert.equal(leafName(repo('a/b/c')), 'c');
  assert.equal(leafName(repo('solo')), 'solo');
});
