import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { WorktreeEntry } from '../../src/core/git/safety';
import { removalPlan, worktreeRole } from '../../src/core/git/worktree';

const entry = (path: string): fc.Arbitrary<WorktreeEntry> =>
  fc.record({
    path: fc.constant(path),
    bare: fc.constant(false),
    prunable: fc.boolean(),
    branch: fc.option(fc.constantFrom('main', 'dev', 'feat/x'), { nil: undefined }),
  });

// What git lists: distinct paths, and a bare entry only first
const worktreeList = fc
  .tuple(fc.uniqueArray(fc.constantFrom('/a', '/b', '/c', '/d', '/e'), { maxLength: 5 }), fc.boolean())
  .chain(([paths, bare]) =>
    fc
      .tuple(...paths.map(entry))
      .map((entries) =>
        bare && entries[0] !== undefined
          ? [{ ...entries[0], bare: true, prunable: false, branch: undefined }, ...entries.slice(1)]
          : entries,
      ),
  );
const anyPath = fc.constantFrom('/a', '/b', '/c', '/d', '/e', '/z');

test('invariant: worktree-role-one-main-first: worktreeRole: at most one worktree is main, it is the first one listed, and a bare entry is no worktree', () => {
  fc.assert(
    fc.property(worktreeList, (entries) => {
      const mains = entries.filter((e) => worktreeRole(entries, e.path) === 'main');
      assert.ok(mains.length <= 1);
      if (mains[0] !== undefined) assert.equal(mains[0], entries[0]);
      if (entries[0] !== undefined && !entries[0].bare) assert.equal(mains.length, 1);
      assert.ok(entries.filter((e) => e.bare).every((e) => worktreeRole(entries, e.path) === undefined));
    }),
  );
});

test('invariant: worktree-removal-never-main-others-in-order: removalPlan: only a linked worktree is removed, and the others keep the order of the list', () => {
  fc.assert(
    fc.property(worktreeList, anyPath, (entries, path) => {
      const plan = removalPlan(entries, path);
      assert.equal(plan.ok, worktreeRole(entries, path) === 'linked');
      if (!plan.ok) return;
      const { others, branch } = plan.value;
      assert.ok(!others.includes(path));
      assert.deepEqual(
        others,
        entries.map((e) => e.path).filter((p) => others.includes(p)),
      );
      const kept = entries.filter((e) => e.path !== path && !e.bare && !e.prunable).map((e) => e.path);
      assert.deepEqual([...others].sort(), [...kept].sort());
      assert.equal(branch, entries.find((e) => e.path === path)?.branch);
    }),
  );
});
