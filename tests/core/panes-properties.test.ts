import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { PANE_KEYS, paneLayout, type PaneInput, type PaneSize } from '../../src/core/panel/panes';
import { PANE_MAX, PANE_MIN } from '../../src/core/panel/prefs';

const share = fc.double({ min: PANE_MIN, max: PANE_MAX, noNaN: true });

const inputs: fc.Arbitrary<PaneInput> = fc.record({
  closed: fc.subarray(Object.values(PANE_KEYS)).map((keys) => new Set<string>(keys)),
  hasRepo: fc.boolean(),
  hasCommit: fc.boolean(),
  reposR: share,
  paneR: share,
});

const isOpen = (size: PaneSize | undefined): boolean => size !== undefined && size.type !== 'collapsed';

test('invariant: panes-open-fill-height: open panes never leave the height unused: one of them fills it', () => {
  fc.assert(
    fc.property(inputs, (input) => {
      const { repos, repo, commit } = paneLayout(input);
      const open = [repos, repo, commit].filter(isOpen);
      assert.equal(
        open.length > 0,
        open.some((size) => size?.type === 'fill'),
      );
    }),
  );
});

test('invariant: panes-below-repos-split-exactly: filling panes below the repositories split exactly the height left', () => {
  fc.assert(
    fc.property(inputs, (input) => {
      const { repo, commit } = paneLayout(input);
      const weights = [repo, commit].flatMap((size) => (size?.type === 'fill' ? [size.weight] : []));
      if (weights.length > 0) assert.ok(Math.abs(weights.reduce((a, b) => a + b, 0) - 1) < 1e-9);
    }),
  );
});

test('invariant: panes-collapsed-iff-closed: a pane is collapsed exactly when its key is closed', () => {
  fc.assert(
    fc.property(inputs, (input) => {
      const layout = paneLayout(input);
      for (const [id, key] of [
        ['repos', PANE_KEYS.repos],
        ['repo', PANE_KEYS.repo],
        ['commit', PANE_KEYS.commit],
      ] as const) {
        const size = layout[id];
        if (size) assert.equal(size.type === 'collapsed', input.closed.has(key));
      }
    }),
  );
});

test('invariant: panes-splitter-between-open-only: a splitter sits only between two open panes', () => {
  fc.assert(
    fc.property(inputs, (input) => {
      const { repos, repo, commit, reposSplitter, commitSplitter } = paneLayout(input);
      assert.equal(reposSplitter, isOpen(repos) && isOpen(repo));
      assert.equal(commitSplitter, isOpen(repo) && isOpen(commit));
    }),
  );
});
