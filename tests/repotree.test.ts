import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { RepoStatus } from '../protocol/protocol';

import { groupRepos, leafName, repoTree, type RepoGroup } from '../core/repo/repotree';

const repo = (name: string, unstaged = 0): RepoStatus => ({
  name,
  path: '/w/' + name,
  branch: 'main',
  detached: false,
  upstream: undefined,
  ahead: 0,
  behind: 0,
  staged: 0,
  unstaged,
  untracked: 0,
  conflicts: 0,
  stash: 0,
  lastCommitAt: undefined,
  lastCommitSubject: '',
});

const shape = (g: RepoGroup): unknown => ({
  name: g.name,
  repos: g.repos.map((r) => r.name),
  groups: g.groups.map(shape),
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
    groups: [
      { name: 'deep/only', repos: ['deep/only/one'], groups: [] },
      {
        name: 'sub',
        repos: ['sub/b', 'sub/a'],
        groups: [
          {
            name: 'z',
            repos: ['sub/z/main'],
            groups: [{ name: '.wt', repos: ['sub/z/.wt/y', 'sub/z/.wt/x'], groups: [] }],
          },
        ],
      },
    ],
  });
  assert.equal(tree.groups[1]!.groups[0]!.path, 'sub/z');
  assert.equal(tree.groups[0]!.path, 'deep/only');
});

test('groupRepos and leafName', () => {
  const tree = repoTree([repo('a/b/c'), repo('a/d'), repo('e')]);
  assert.deepEqual(
    groupRepos(tree.groups[0]!)
      .map((r) => r.name)
      .sort(),
    ['a/b/c', 'a/d'],
  );
  assert.equal(leafName(repo('a/b/c')), 'c');
  assert.equal(leafName(repo('solo')), 'solo');
});
