import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { ReadableRepo, SkippedRepo } from '../../src/protocol/protocol';

import { reposPaneView, type FolderGroupView, type ReposPaneState } from '../../src/core/panel/repos-pane';
import { skipKey } from '../../src/core/panel/skipped';

const repo = (name: string, over: Partial<ReadableRepo> = {}): ReadableRepo => ({
  name,
  path: `/w/${name}`,
  branch: 'main',
  detached: false,
  ahead: 0,
  behind: 0,
  staged: 0,
  unstaged: 0,
  untracked: 0,
  conflicts: 0,
  stash: 0,
  lastCommitSubject: '',
  linkedWorktree: false,
  ...over,
});

const skippedRepo = (name: string, reason: SkippedRepo['reason'] = 'outside-trusted'): SkippedRepo => ({
  name,
  path: `/w/${name}`,
  reason,
  detail: '',
});

const state = (over: Partial<ReposPaneState> = {}): ReposPaneState => ({
  repos: [],
  hidden: new Set(),
  showHidden: false,
  onlyDirty: false,
  repoView: 'flat',
  blocked: '',
  root: '/w',
  source: 'setting',
  skipped: [],
  skipSeen: new Set(),
  skippedOpen: false,
  repoSearch: { type: 'closed' },
  ...over,
});

const names = (g: FolderGroupView): string[] => [
  ...g.repos.flatMap((n) => [n.repo.name, ...names(n.nested)]),
  ...g.folders.flatMap((f) => names(f.folderGroup)),
];

test('the count is the number of repos the list shows', () => {
  const repos = [repo('a'), repo('b', { unstaged: 1 }), repo('c')];
  assert.equal(reposPaneView(state({ repos }), false).count, 3);
  assert.equal(reposPaneView(state({ repos, hidden: new Set(['/w/a']) }), false).count, 2);
  assert.equal(reposPaneView(state({ repos, hidden: new Set(['/w/a']), showHidden: true }), false).count, 3);
  assert.equal(reposPaneView(state({ repos, onlyDirty: true }), false).count, 1);
});

test('the flat list shows the repos in order of changes, then name', () => {
  const view = reposPaneView(state({ repos: [repo('b'), repo('a'), repo('c', { staged: 1 })] }), false);
  assert.equal(view.body.type, 'flat');
  assert.deepEqual(view.body.type === 'flat' && view.body.repos.map((r) => r.name), ['c', 'a', 'b']);
});

test('the tree puts the repos under their folders, with counts, changes and the hide choice', () => {
  const repos = [repo('top'), repo('sub/a'), repo('sub/b', { unstaged: 2 }), repo('sub/c', { unstaged: 1 })];
  const view = reposPaneView(
    state({ repos, repoView: 'tree', hidden: new Set(['/w/sub/c']), showHidden: true }),
    false,
  );
  assert.equal(view.body.type, 'tree');
  if (view.body.type !== 'tree') return;
  assert.deepEqual(
    view.body.folderGroup.repos.map((n) => n.repo.name),
    ['top'],
  );
  const [sub, ...rest] = view.body.folderGroup.folders;
  assert.equal(rest.length, 0);
  assert.equal(sub?.title, 'sub');
  assert.equal(sub?.key, `r:${sub?.hide.folder}`);
  assert.equal(sub?.count, 3);
  assert.equal(sub?.dirty, 1);
  assert.deepEqual([...(sub?.hide.paths ?? [])].sort(), ['/w/sub/a', '/w/sub/b', '/w/sub/c']);
  assert.equal(sub?.hide.n, 3);
  assert.equal(sub?.hide.hidden, false);
  assert.equal(sub?.hide.tip, 'tipHideFolderGroup');
});

test('a folder whose repos are all hidden offers to unhide them', () => {
  const repos = [repo('sub/a'), repo('sub/b')];
  const view = reposPaneView(
    state({ repos, repoView: 'tree', hidden: new Set(['/w/sub/a', '/w/sub/b']), showHidden: true }),
    false,
  );
  const folder = view.body.type === 'tree' ? view.body.folderGroup.folders[0] : undefined;
  assert.equal(folder?.hide.hidden, true);
  assert.equal(folder?.hide.tip, 'tipUnhideFolderGroup');
  assert.equal(folder?.dirty, 0);
});

test('the tree lists every shown repo once', () => {
  const repos = [repo('a/x'), repo('a/y'), repo('b/z/w'), repo('top')];
  const view = reposPaneView(state({ repos, repoView: 'tree' }), false);
  assert.deepEqual(view.body.type === 'tree' && [...names(view.body.folderGroup)].sort(), [
    'a/x',
    'a/y',
    'b/z/w',
    'top',
  ]);
});

test('an empty list gives the reason and no trust button when nothing is blocked', () => {
  const view = reposPaneView(state(), false);
  assert.deepEqual(view.body, { type: 'empty', reason: 'noRepos', root: '/w', trust: undefined });
});

test('a blocked root offers to trust the folder, named by its last segment', () => {
  const view = reposPaneView(state({ blocked: 'root-untrusted', root: '/home/me/code' }), false);
  assert.deepEqual(view.body, {
    type: 'empty',
    reason: 'rootUntrusted',
    root: '/home/me/code',
    trust: { path: '/home/me/code', name: 'code' },
  });
});

test('a blocked list without a root has nothing to trust', () => {
  const view = reposPaneView(state({ blocked: 'no-trusted-dirs', root: '' }), false);
  assert.equal(view.body.type === 'empty' && view.body.trust, undefined);
});

test('repos outside the trusted folders: the list offers the folder only while the notice is closed', () => {
  const skipped = [skippedRepo('x')];
  const trust = (over: Partial<ReposPaneState>) => {
    const body = reposPaneView(state({ skipped, ...over }), false).body;
    return body.type === 'empty' ? [body.reason, body.trust !== undefined] : body.type;
  };
  assert.deepEqual(trust({}), ['noTrustedRepos', false]);
  assert.deepEqual(trust({ skipSeen: new Set(skipped.map(skipKey)) }), ['noTrustedRepos', true]);
  assert.deepEqual(trust({ skipSeen: new Set(skipped.map(skipKey)), skippedOpen: true }), ['noTrustedRepos', false]);
});

test('when everything is hidden the list is empty, and the folder is not offered', () => {
  const view = reposPaneView(state({ repos: [repo('a')], hidden: new Set(['/w/a']) }), false);
  assert.deepEqual(view.body, { type: 'empty', reason: 'noRepos', root: '/w', trust: undefined });
});

test('hidden repos do not offer root trust after the skipped notice is dismissed', () => {
  const skipped = [skippedRepo('outside')];
  const view = reposPaneView(
    state({
      repos: [repo('a')],
      hidden: new Set(['/w/a']),
      skipped,
      skipSeen: new Set(skipped.map(skipKey)),
    }),
    false,
  );
  assert.deepEqual(view.body, { type: 'empty', reason: 'noTrustedRepos', root: '/w', trust: undefined });
});

test('the header buttons: skipped, hidden, changes filter and the view toggle', () => {
  const skipped = [skippedRepo('x'), skippedRepo('y')];
  const view = reposPaneView(
    state({
      repos: [repo('a'), repo('b')],
      hidden: new Set(['/w/a']),
      onlyDirty: true,
      repoView: 'tree',
      skipped,
      skippedOpen: true,
    }),
    false,
  );
  assert.deepEqual(view.actions, {
    skipped: { count: 2, open: true },
    hidden: { count: 1, active: false },
    onlyDirty: true,
    repoView: 'tree',
    searchOpen: false,
  });
});

test('the skipped button stays while repos are skipped, and shows whether the notice is open', () => {
  const skipped = [skippedRepo('x')];
  const open = (over: Partial<ReposPaneState>) => reposPaneView(state({ skipped, ...over }), false).actions?.skipped;
  assert.deepEqual(open({}), { count: 1, open: true });
  assert.deepEqual(open({ skipSeen: new Set(skipped.map(skipKey)) }), { count: 1, open: false });
  assert.equal(reposPaneView(state(), false).actions?.skipped, undefined);
});

test('a collapsed pane has no header buttons but still has its count', () => {
  const view = reposPaneView(state({ repos: [repo('a')] }), true);
  assert.equal(view.actions, undefined);
  assert.equal(view.count, 1);
});

test('the hidden button counts the hidden repos, and is active while they are shown', () => {
  const repos = [repo('a'), repo('b')];
  const hidden = reposPaneView(state({ repos, hidden: new Set(['/w/a', '/w/other']), showHidden: true }), false).actions
    ?.hidden;
  assert.deepEqual(hidden, { count: 1, active: true });
  assert.equal(reposPaneView(state({ repos }), false).actions?.hidden, undefined);
});

const treeOf = (over: Partial<ReposPaneState>): FolderGroupView => {
  const { body } = reposPaneView(state({ repoView: 'tree', ...over }), false);
  assert.ok(body.type === 'tree');
  return body.folderGroup;
};

test('reposPaneView: a nested repo falls back to a folder group when its parent is not shown', () => {
  const repos = [repo('kid'), repo('kid/deep', { unstaged: 1 })];
  for (const over of [{ hidden: new Set(['/w/kid']) }, { onlyDirty: true }]) {
    const tree = treeOf({ repos, ...over });
    assert.deepEqual(tree.repos, []);
    assert.deepEqual(
      tree.folders.map((f) => [f.title, names(f.folderGroup)]),
      [['kid', ['kid/deep']]],
    );
  }
});

test('reposPaneView: a folder group counts and hides nested repos too', () => {
  const repos = [repo('sub/kid'), repo('sub/kid/deep', { unstaged: 1 })];
  const [sub] = treeOf({ repos }).folders;
  assert.equal(sub?.count, 2);
  assert.equal(sub?.dirty, 1);
  assert.deepEqual(sub?.hide.paths, ['/w/sub/kid', '/w/sub/kid/deep']);
});

const open = (query: string) => ({ type: 'open', query }) as const;
const found = (over: Partial<ReposPaneState>): string[] => {
  const { body } = reposPaneView(state(over), false);
  return body.type === 'flat' ? body.repos.map((r) => r.name).sort() : [];
};

test('repos pane: the search matches any part of the relative path', () => {
  const repos = [repo('repo-deck/repos/sticky-tools'), repo('flint')];
  for (const query of ['repos', 'STICKY', 'deck sticky'])
    assert.deepEqual(found({ repos, repoSearch: open(query) }), ['repo-deck/repos/sticky-tools'], query);
  assert.deepEqual(found({ repos, repoSearch: open('/w') }), []);
});

test('repos pane: the search matches the branch name', () => {
  const repos = [
    repo('a', { branch: 'feat/login' }),
    repo('b', { branch: 'feat/login', detached: true }),
    { name: 'c', path: '/w/c', error: 'e' },
  ];
  assert.deepEqual(found({ repos, repoSearch: open('login') }), ['a']);
  assert.deepEqual(found({ repos, repoSearch: open('c') }), ['c']);
});

test('repos pane: the search combines with the other filters', () => {
  const repos = [repo('x1', { unstaged: 1 }), repo('x2'), repo('x3', { unstaged: 1 }), repo('y', { unstaged: 1 })];
  const over = { repos, repoSearch: open('x'), onlyDirty: true, hidden: new Set(['/w/x3']) };
  assert.deepEqual(found(over), ['x1']);
  assert.deepEqual(found({ ...over, showHidden: true }), ['x1', 'x3']);
  assert.equal(reposPaneView(state(over), false).count, 1);
});

test('repos pane: a search without matches says so', () => {
  const view = reposPaneView(state({ repos: [repo('a')], repoSearch: open(' zz ') }), false);
  assert.deepEqual(view.body, { type: 'no-match', query: 'zz' });
  assert.equal(view.count, 0);
  assert.equal(reposPaneView(state({ repoSearch: open('zz') }), false).body.type, 'empty');
});

test('repos pane: an open search marks its button, and folders get keys of their own while it has a query', () => {
  const repos = [repo('g/a')];
  const view = (query: string) => reposPaneView(state({ repos, repoView: 'tree', repoSearch: open(query) }), false);
  const keys = (query: string): string[] => {
    const { body } = view(query);
    return body.type === 'tree' ? body.folderGroup.folders.map((f) => f.key) : [];
  };
  assert.equal(view('').actions?.searchOpen, true);
  assert.deepEqual(keys(''), ['r:g']);
  assert.deepEqual(keys('a'), ['rs:g']);
});
