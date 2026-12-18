import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { ReadableRepo, SkippedRepo } from '../../src/protocol/protocol';

import {
  reposPaneView,
  type FolderGroupView,
  type FolderView,
  type ReposPaneState,
} from '../../src/core/panel/repos-pane';
import { skipKey } from '../../src/core/panel/skipped';
import { shownRepos } from '../../src/core/repo/repotree';
import { dirtyCount } from '../../src/core/repo/summary';

const segment = fc.stringMatching(/^[a-z0-9]{1,3}$/);
const count = fc.nat({ max: 2 });

const repoNames = fc.uniqueArray(
  fc.array(segment, { minLength: 1, maxLength: 3 }).map((p) => p.join('/')),
  {
    maxLength: 8,
  },
);

const repoOf = (name: string, changes: number): ReadableRepo => ({
  name,
  path: `/w/${name}`,
  branch: 'main',
  detached: false,
  ahead: 0,
  behind: 0,
  staged: 0,
  unstaged: changes,
  untracked: 0,
  conflicts: 0,
  stash: 0,
  lastCommitSubject: '',
  linkedWorktree: false,
});

const skippedRepos = fc.array(
  fc
    .record({
      name: segment,
      reason: fc.constantFrom('trust-revoked', 'outside-trusted', 'bad-git'),
      detail: fc.constantFrom('', 'x'),
    })
    .map((r): SkippedRepo => ({ ...r, path: `/s/${r.name}` })),
  { maxLength: 3 },
);

const states: fc.Arbitrary<ReposPaneState> = repoNames
  .chain((names) =>
    fc.record({
      repos: fc
        .array(count, { minLength: names.length, maxLength: names.length })
        .map((changes) => names.map((n, i) => repoOf(n, changes[i] ?? 0))),
      hidden: fc.subarray(names.map((n) => `/w/${n}`)).map((p) => new Set(p)),
      showHidden: fc.boolean(),
      onlyDirty: fc.boolean(),
      repoView: fc.constantFrom('flat', 'tree'),
      blocked: fc.constantFrom('', 'no-trusted-dirs', 'root-untrusted'),
      root: fc.constantFrom('', '/w', '/home/me/code'),
      source: fc.constantFrom('', 'ambiguous', 'setting'),
      skipped: skippedRepos,
      skippedOpen: fc.boolean(),
      repoSearch: fc.oneof(
        fc.constant<ReposPaneState['repoSearch']>({ type: 'closed' }),
        fc.constantFrom('', 'a', 'main', 'a 1').map((query): ReposPaneState['repoSearch'] => ({ type: 'open', query })),
      ),
    }),
  )
  .chain((s) => fc.subarray(s.skipped.map(skipKey)).map((seen): ReposPaneState => ({ ...s, skipSeen: new Set(seen) })));

const withView = fc.tuple(states, fc.boolean());

const treeRepos = (g: FolderGroupView): readonly ReadableRepo[] => [
  ...g.repos.flatMap((n) => [...(n.repo.error === undefined ? [n.repo] : []), ...treeRepos(n.nested)]),
  ...g.folders.flatMap((f) => treeRepos(f.folderGroup)),
];

const folders = (g: FolderGroupView): readonly FolderView[] => [
  ...g.repos.flatMap((n) => folders(n.nested)),
  ...g.folders.flatMap((f) => [f, ...folders(f.folderGroup)]),
];

test('invariant: repos-pane-body-lists-shown-repos: the body lists exactly the repos the filters leave, once each, and is empty only when none are left', () => {
  fc.assert(
    fc.property(withView, ([s, collapsed]) => {
      const view = reposPaneView(s, collapsed);
      const words = s.repoSearch.type === 'open' ? s.repoSearch.query.split(' ').filter(Boolean) : [];
      const found = (text: string): boolean => words.every((w) => text.includes(w));
      const unsearched = shownRepos(s.repos, s);
      const shown = unsearched
        .filter((r) => found(r.name) || (r.error === undefined && found(r.branch)))
        .map((r) => r.path);
      assert.equal(view.count, shown.length);
      const listed =
        view.body.type === 'flat'
          ? view.body.repos.map((r) => r.path)
          : view.body.type === 'tree'
            ? treeRepos(view.body.folderGroup).map((r) => r.path)
            : [];
      assert.deepEqual([...listed].sort(), [...shown].sort());
      assert.equal(view.body.type === 'empty', unsearched.length === 0);
      assert.equal(view.body.type === 'no-match', unsearched.length > 0 && shown.length === 0);
      if (shown.length > 0) assert.equal(view.body.type, s.repoView);
    }),
  );
});

test('invariant: repos-pane-folder-counts: a folder counts the repos below it, its changes count only the shown ones with changes, and its hide choice covers exactly them', () => {
  fc.assert(
    fc.property(states, (s) => {
      const view = reposPaneView({ ...s, repoView: 'tree' }, false);
      if (view.body.type !== 'tree') return;
      for (const f of folders(view.body.folderGroup)) {
        const below = treeRepos(f.folderGroup);
        assert.equal(f.count, below.length);
        assert.equal(f.dirty, below.filter((r) => !s.hidden.has(r.path) && dirtyCount(r) > 0).length);
        assert.ok(f.dirty <= f.count);
        assert.deepEqual(
          f.hide.paths,
          below.map((r) => r.path),
        );
        assert.equal(f.hide.n, f.count);
        assert.equal(
          f.hide.hidden,
          below.every((r) => s.hidden.has(r.path)),
        );
        assert.equal(f.hide.tip, f.hide.hidden ? 'tipUnhideFolderGroup' : 'tipHideFolderGroup');
      }
    }),
  );
});

test('invariant: repos-pane-trust-offer: the empty list offers a folder to trust only if it has one, and never while the notice is open without a blocked root', () => {
  fc.assert(
    fc.property(states, (s) => {
      const { body } = reposPaneView(s, false);
      if (body.type !== 'empty') return;
      if (body.trust !== undefined) {
        assert.equal(body.trust.path, s.root);
        assert.notEqual(s.root, '');
      }
      if (s.blocked !== '' && s.root !== '') assert.notEqual(body.trust, undefined);
      if (s.blocked === '' && s.skipped.some((r) => !s.skipSeen.has(skipKey(r)))) assert.equal(body.trust, undefined);
      if (s.blocked === '' && s.repos.length > 0) assert.equal(body.trust, undefined);
    }),
  );
});

test('invariant: repos-pane-actions-follow-state: a collapsed pane has no buttons, otherwise the buttons carry the counts and flags of the state', () => {
  fc.assert(
    fc.property(withView, ([s, collapsed]) => {
      const { actions } = reposPaneView(s, collapsed);
      if (collapsed) return assert.equal(actions, undefined);
      assert.equal(actions?.onlyDirty, s.onlyDirty);
      assert.equal(actions?.repoView, s.repoView);
      assert.equal(actions?.skipped?.count, s.skipped.length > 0 ? s.skipped.length : undefined);
      const hiddenRepos = s.repos.filter((r) => s.hidden.has(r.path)).length;
      assert.equal(actions?.hidden?.count, hiddenRepos > 0 ? hiddenRepos : undefined);
      if (actions?.hidden) assert.equal(actions.hidden.active, s.showHidden);
      if (s.skippedOpen && s.skipped.length > 0) assert.equal(actions?.skipped?.open, true);
    }),
  );
});

test('invariant: repos-pane-search-only-narrows: a search shows a part of the list without it', () => {
  fc.assert(
    fc.property(states, (s) => {
      const paths = (v: ReposPaneState): readonly string[] => {
        const { body } = reposPaneView(v, false);
        if (body.type === 'flat') return body.repos.map((r) => r.path);
        return body.type === 'tree' ? treeRepos(body.folderGroup).map((r) => r.path) : [];
      };
      const all = paths({ ...s, repoSearch: { type: 'closed' } });
      const some = paths(s);
      assert.ok(some.every((p) => all.includes(p)));
      assert.equal(reposPaneView(s, false).count, some.length);
    }),
  );
});
