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
  repos: g.repos.map(({ repo: r, nested }) =>
    nested.repos.length + nested.folderGroups.length > 0 ? { name: r.name, nested: shape(nested) } : r.name,
  ),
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

test('repoTree: a nested repo sits under its parent repo', () => {
  const tree = repoTree([
    repo('kid'),
    repo('kid/deep'),
    repo('kid/deep/er'),
    repo('kid/sub/lib', 1),
    repo('kid/.worktrees/topic'),
    repo('other'),
  ]);
  assert.deepEqual(shape(tree), {
    name: '',
    repos: [
      {
        name: 'kid',
        nested: {
          name: 'kid',
          repos: [{ name: 'kid/deep', nested: { name: 'kid/deep', repos: ['kid/deep/er'], folderGroups: [] } }],
          folderGroups: [
            { name: '.worktrees', repos: ['kid/.worktrees/topic'], folderGroups: [] },
            { name: 'sub', repos: ['kid/sub/lib'], folderGroups: [] },
          ],
        },
      },
      'other',
    ],
    folderGroups: [],
  });
  assert.equal(tree.repos[0]!.nested.folderGroups[1]!.path, 'kid/sub');
});

test('repoTree: the root repo does not take the other repos under it', () => {
  // the root repo is labeled with its folder name, the others relative to it
  const root = { ...repo('ws'), path: '/w/ws' };
  const kid = { ...repo('kid'), path: '/w/ws/kid' };
  const namesake = { ...repo('ws/x'), path: '/w/ws/ws/x' };
  assert.deepEqual(shape(repoTree([root, kid, namesake])), {
    name: '',
    repos: ['kid', 'ws'],
    folderGroups: [{ name: 'ws', repos: ['ws/x'], folderGroups: [] }],
  });
});

test('repoTree: a worktree outside the root does not take repos of a folder with its name', () => {
  const outside = { ...repo('kid'), path: '/elsewhere/kid' };
  assert.deepEqual(shape(repoTree([outside, repo('kid/a')])), {
    name: '',
    repos: ['kid'],
    folderGroups: [{ name: 'kid', repos: ['kid/a'], folderGroups: [] }],
  });
});
