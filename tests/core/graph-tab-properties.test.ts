import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { Branch, GraphCommit, GraphRef, ReadableRepo } from '../../src/protocol/protocol';

import { UNCOMMITTED } from '../../src/core/graph/layout';
import { emptyGraph, type GraphData } from '../../src/core/graph/state';
import { graphFilter, graphTabView, switchTarget, type GraphTabInput } from '../../src/core/panel/graph-tab';
import { LOADING } from '../../src/core/remote';

const count = fc.nat({ max: 3 });
const name = fc.stringMatching(/^[a-z0-9]{1,5}$/);

const repos: fc.Arbitrary<ReadableRepo> = fc.record({
  name: fc.constant('app'),
  path: name,
  branch: name,
  detached: fc.boolean(),
  ahead: fc.constant(0),
  behind: fc.constant(0),
  staged: count,
  unstaged: count,
  untracked: count,
  conflicts: count,
  stash: fc.constant(0),
  lastCommitSubject: fc.constant(''),
  linkedWorktree: fc.constant(false),
});

const commits: fc.Arbitrary<readonly GraphCommit[]> = fc.uniqueArray(name, { maxLength: 8 }).map((hashes) =>
  hashes.map((hash, i): GraphCommit => ({
    hash,
    author: 'a',
    at: 0,
    subject: hash,
    parents: hashes.slice(i + 1, i + 2),
    refs: [],
  })),
);

// Names other than the two the tab uses for its own choices.
const branchNames = fc.uniqueArray(
  name.filter((n) => n !== 'HEAD'),
  { maxLength: 5 },
);

const branches = (names: readonly string[], remote: boolean): readonly Branch[] =>
  names.map((n) => ({ name: n, remote, current: false, track: '' }));

const inputs = fc
  .record({
    repo: repos,
    commits,
    locals: branchNames,
    remoteNames: branchNames,
    branch: fc.oneof(fc.constantFrom('', 'HEAD'), name),
    openHash: fc.option(name, { nil: undefined }),
    hasHead: fc.boolean(),
    remotes: fc.boolean(),
  })
  .map(({ repo, commits, locals, remoteNames, branch, openHash, hasHead, remotes }) => {
    const graph: GraphData = {
      ...emptyGraph(300, branch),
      loading: false,
      commits,
      head: hasHead ? commits[0]?.hash : undefined,
      commit: openHash === undefined ? undefined : { hash: openHash, detail: LOADING, fileSel: undefined },
    };
    const input: GraphTabInput = {
      graph,
      repo,
      branches: [...branches(locals, false), ...branches(remoteNames, true)],
      remotes,
    };
    return { input, locals, graph, repo };
  });

const readyOf = (input: GraphTabInput) => {
  const view = graphTabView(input);
  return view.type === 'ready' ? view : assert.fail('not ready');
};

test('invariant: graph-tab-lines-match-layout-rows: every line has one layout row, in the same order', () => {
  fc.assert(
    fc.property(inputs, ({ input }) => {
      const view = readyOf(input);
      assert.equal(view.lines.length, view.layout.rows.length);
      for (const [i, line] of view.lines.entries()) {
        assert.equal(view.layout.rows[i]?.hash, line.type === 'commit' ? line.commit.hash : UNCOMMITTED);
      }
    }),
  );
});

test('invariant: graph-tab-commit-lines-keep-order: the commit lines are the commits, in their order', () => {
  fc.assert(
    fc.property(inputs, ({ input, graph }) => {
      const hashes = readyOf(input).lines.flatMap((l) => (l.type === 'commit' ? [l.commit.hash] : []));
      assert.deepEqual(
        hashes,
        graph.commits.map((c) => c.hash),
      );
    }),
  );
});

test('invariant: graph-tab-uncommitted-line: one uncommitted line comes first, exactly when changes sit on a known HEAD of the branch shown', () => {
  fc.assert(
    fc.property(inputs, ({ input, graph, repo }) => {
      const { lines } = readyOf(input);
      const dirty = repo.staged + repo.unstaged + repo.untracked + repo.conflicts;
      const expected = dirty > 0 && graph.head !== undefined && (graph.branch === '' || graph.branch === 'HEAD');
      assert.deepEqual(
        lines.flatMap((l, i) => (l.type === 'uncommitted' ? [i] : [])),
        expected ? [0] : [],
      );
      if (expected) assert.deepEqual(lines[0], { type: 'uncommitted', files: dirty });
    }),
  );
});

test('invariant: graph-tab-current-line-is-open-commit: the current line is the open commit, and there is at most one', () => {
  fc.assert(
    fc.property(inputs, ({ input, graph }) => {
      const current = readyOf(input).lines.flatMap((l) => (l.type === 'commit' && l.current ? [l.commit.hash] : []));
      const open = graph.commit?.hash;
      assert.deepEqual(current, open !== undefined && graph.commits.some((c) => c.hash === open) ? [open] : []);
    }),
  );
});

test('invariant: graph-tab-branch-choices-select-one: the choices are all, current, the local branches and the branch shown if it is none of them, and exactly that one is selected', () => {
  fc.assert(
    fc.property(inputs, ({ input, graph, locals }) => {
      const { branches: options } = readyOf(input);
      const listed = ['', 'HEAD', ...locals];
      assert.deepEqual(
        options.map((o) => o.value),
        listed.includes(graph.branch) ? listed : [...listed, graph.branch],
      );
      assert.deepEqual(
        options.filter((o) => o.selected).map((o) => o.value),
        [graph.branch],
      );
    }),
  );
});

test('invariant: graph-tab-switch-target-matches-label: a label leads only to a branch with its name and kind that is not checked out', () => {
  const branch: fc.Arbitrary<Branch> = fc.record({
    name: fc.constantFrom('a', 'b', 'o/a'),
    remote: fc.boolean(),
    current: fc.boolean(),
    track: fc.constant(''),
  });
  const ref: fc.Arbitrary<GraphRef> = fc.record({
    name: fc.constantFrom('a', 'b', 'o/a'),
    kind: fc.constantFrom('head' as const, 'remote' as const, 'tag' as const),
  });
  fc.assert(
    fc.property(ref, fc.array(branch, { maxLength: 6 }), (ref, branches) => {
      const fits = branches.filter(
        (b) => ref.kind !== 'tag' && b.name === ref.name && b.remote === (ref.kind === 'remote') && !b.current,
      );
      assert.equal(switchTarget(ref, branches), fits[0]);
    }),
  );
});

test('invariant: graph-tab-filter-names-one-branch: local and remote branches never ask for the same ref', () => {
  // git rejects a branch name that starts with `refs/`
  const named = fc.record({ name: fc.constantFrom('o/a', 'o/b'), remote: fc.boolean() });
  fc.assert(
    fc.property(named, named, (a, b) => {
      assert.equal(graphFilter(a) === graphFilter(b), a.name === b.name && a.remote === b.remote);
    }),
  );
});
