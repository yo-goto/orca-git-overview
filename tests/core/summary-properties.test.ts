import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { RepoStatus } from '../../src/protocol/protocol';

import { branchGroups, summarize, type BranchGroup } from '../../src/core/repo/summary';

const count = fc.nat(2);
// Few branch names, so that two lists often share one
const head = fc.oneof(
  fc.constantFrom('main', 'dev', 'detached').map((branch) => ({ branch, detached: false })),
  fc.constant({ branch: '(detached)', detached: true }),
);
const readable = fc
  .record({
    name: fc.string(),
    head,
    ahead: count,
    behind: count,
    staged: count,
    unstaged: count,
    untracked: count,
    conflicts: count,
  })
  .map(({ head: at, ...r }): RepoStatus => ({
    ...r,
    ...at,
    path: `/w/${r.name}`,
    stash: 0,
    lastCommitSubject: '',
    linkedWorktree: false,
  }));
const unreadable = fc.string().map((name): RepoStatus => ({ name, path: `/w/${name}`, error: 'e' }));
const repos = fc.array(fc.oneof({ arbitrary: readable, weight: 4 }, { arbitrary: unreadable, weight: 1 }));

const COUNTS = ['total', 'dirty', 'behind', 'ahead', 'conflicts', 'errors'] as const;

const keyOf = (g: BranchGroup): string => JSON.stringify([g.detached, g.branch]);
const members = (list: readonly RepoStatus[]): ReadonlyMap<string, readonly string[]> =>
  new Map(branchGroups(list).map((g) => [keyOf(g), g.repos]));

test('invariant: summary-empty-is-zero: summarize: no repos count as zero', () => {
  assert.deepEqual(summarize([]), {
    total: 0,
    dirty: 0,
    behind: 0,
    ahead: 0,
    conflicts: 0,
    errors: 0,
    branches: 0,
  });
});

test('invariant: summary-counts-add-up: summarize: each count of two lists together is the sum of their counts', () => {
  fc.assert(
    fc.property(repos, repos, (a, b) => {
      const [left, right, both] = [summarize(a), summarize(b), summarize([...a, ...b])];
      for (const k of COUNTS) assert.equal(both[k], left[k] + right[k], k);
    }),
  );
});

test('invariant: summary-branches-union: summarize: the branches of two lists together are the union of their branches', () => {
  fc.assert(
    fc.property(repos, repos, (a, b) => {
      const union = new Set([...members(a).keys(), ...members(b).keys()]);
      assert.equal(summarize([...a, ...b]).branches, union.size);
    }),
  );
});

test('invariant: summary-branch-groups-concatenate: branchGroups: two lists together hold, per branch, the repos of the first and then of the second', () => {
  fc.assert(
    fc.property(repos, repos, (a, b) => {
      const [left, right] = [members(a), members(b)];
      const merged = new Map(
        [...new Set([...left.keys(), ...right.keys()])].map((k) => [
          k,
          [...(left.get(k) ?? []), ...(right.get(k) ?? [])],
        ]),
      );
      assert.deepEqual(members([...a, ...b]), merged);
    }),
  );
});
