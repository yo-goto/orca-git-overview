import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { GrepResult, RepoStatus } from '../../src/protocol/protocol';

import { initialState, repoChanges, update, type Msg, type PanelState } from '../../src/core/panel/model';

const repo = (path: string): RepoStatus => ({
  name: path,
  path,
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
});
const scan = (...paths: string[]) => ({
  root: '/w',
  source: '',
  workspacePath: '/w',
  blocked: '',
  repos: paths.map(repo),
  skipped: [],
  tookMs: 1,
});
const run = (s: PanelState, ...msgs: Msg[]): PanelState => msgs.reduce(update, s);
const file = { path: 'a', statusLetter: 'M', changeGroup: 'unstaged' as const };

test('update: an answer for a replaced file load is dropped', () => {
  const first = run(initialState, { type: 'select', path: '/w/a' }, { type: 'filesLoading' });
  const second = update(first, { type: 'filesLoading' });
  const value = { files: [file], total: 1 };
  assert.equal(
    update(second, { type: 'filesLoaded', path: '/w/a', load: first.filesLoad, value }).files.type,
    'loading',
  );
  assert.deepEqual(update(second, { type: 'filesLoaded', path: '/w/a', load: second.filesLoad, value }).files, {
    type: 'ready',
    value,
  });
});

test('update: an answer for another repo is dropped', () => {
  const s = run(initialState, { type: 'select', path: '/w/a' }, { type: 'treeLoading' });
  const value = { paths: ['x'], dirs: [], total: 1 };
  const moved = update(s, { type: 'select', path: '/w/b' });
  assert.equal(update(moved, { type: 'treeLoaded', path: '/w/a', load: s.treeLoad, value }).tree.type, 'loading');
  const late = update(moved, { type: 'branchesLoaded', path: '/w/a', load: moved.branchesLoad, branches: [] });
  assert.equal(late.branches.type, 'loading');
});

test('update: a failed reload keeps the files and reports the error at the top', () => {
  const s = run(initialState, { type: 'select', path: '/w/a' }, { type: 'filesLoading' });
  const ready = update(s, { type: 'filesLoaded', path: '/w/a', load: s.filesLoad, value: { files: [file], total: 1 } });
  const again = update(ready, { type: 'filesLoading' });
  const failed = update(again, {
    type: 'filesFailed',
    path: '/w/a',
    load: again.filesLoad,
    failure: 'boom',
    message: 'Files: boom',
  });
  assert.equal(failed.failure, 'boom');
  assert.equal(failed.files.type, 'ready');
  const first = update(s, {
    type: 'filesFailed',
    path: '/w/a',
    load: s.filesLoad,
    failure: 'boom',
    message: 'Files: boom',
  });
  assert.equal(first.failure, undefined);
  assert.deepEqual(first.files, { type: 'failed', message: 'Files: boom' });
});

test('update: graph answers of an older load or another selection are dropped', () => {
  const page = { commits: [], head: 'h', hasMore: false };
  const one = run(initialState, { type: 'select', path: '/w/a' }, { type: 'graphLoading', limit: 300, branch: 'HEAD' });
  const two = update(one, { type: 'graphLoading', limit: 600, branch: 'HEAD' });
  assert.equal(two.graph?.session, one.graph?.session);
  assert.equal(update(two, { type: 'graphLoaded', load: one.graph!.load, page }).graph?.loading, true);
  assert.equal(update(two, { type: 'graphLoaded', load: two.graph!.load, page }).graph?.loading, false);

  const opened = update(two, { type: 'commitOpen', hash: 'h' });
  const other = run(opened, { type: 'select', path: '/w/a' }, { type: 'graphLoading', limit: 300, branch: 'HEAD' });
  assert.notEqual(other.graph?.session, opened.graph?.session);
  const detail = { body: 'b', files: [] };
  const late = update(other, { type: 'commitLoaded', session: opened.graph!.session, hash: 'h', detail });
  assert.equal(late.graph?.commit, undefined);
});

test('update: a scan that drops the selected repo clears the detail', () => {
  const s = run(initialState, { type: 'scanned', scan: scan('/w/a', '/w/b') }, { type: 'select', path: '/w/b' });
  assert.equal(update(s, { type: 'scanned', scan: scan('/w/a', '/w/b') }).selected, '/w/b');
  assert.equal(update(s, { type: 'scanned', scan: scan('/w/a') }).selected, undefined);
});

test('update: a repo read again replaces only that repo of the scan', () => {
  const s = update(initialState, { type: 'scanned', scan: scan('/w/a', '/w/b', '/w/c') });
  const b = { ...repo('/w/b'), staged: 2 };
  const next = update(s, { type: 'repoRead', repo: b });
  assert.deepEqual(next.repos, [repo('/w/a'), b, repo('/w/c')]);
  assert.deepEqual(update(s, { type: 'repoRead', repo: repo('/w/gone') }).repos, s.repos);
});

test('update: hiding the selected repo clears the detail unless hidden repos are shown', () => {
  const s = run(initialState, { type: 'scanned', scan: scan('/w/a') }, { type: 'select', path: '/w/a' });
  assert.equal(update(s, { type: 'hide', paths: ['/w/a'], hide: true }).selected, undefined);
  const shown = update(s, { type: 'showHidden', on: true });
  assert.equal(update(shown, { type: 'hide', paths: ['/w/a'], hide: true }).selected, '/w/a');
  assert.deepEqual([...update(s, { type: 'hide', paths: ['/w/a'], hide: true }).hidden], ['/w/a']);
});

test('update: turning hidden repos off clears the detail of a hidden selected repo', () => {
  const s = run(
    initialState,
    { type: 'scanned', scan: scan('/w/a', '/w/b') },
    { type: 'showHidden', on: true },
    { type: 'hide', paths: ['/w/a'], hide: true },
    { type: 'select', path: '/w/a' },
  );
  assert.equal(update(s, { type: 'showHidden', on: false }).selected, undefined);
  const other = update(s, { type: 'select', path: '/w/b' });
  assert.equal(update(other, { type: 'showHidden', on: false }).selected, '/w/b');
});

test('update: asking to discard a folder opens its section and cancels a file discard', () => {
  const s = run(
    initialState,
    { type: 'section', key: 'g:unstaged', closed: true },
    { type: 'discardAsk', file: { path: 'a', changeGroup: 'unstaged' } },
    { type: 'discardAskDir', key: 'd:src', section: 'g:unstaged' },
  );
  assert.equal(s.discard, undefined);
  assert.equal(s.discardDir, 'd:src');
  assert.equal(s.closed.has('g:unstaged'), false);
  assert.equal(update(s, { type: 'discardAskDir', key: 'd:src', section: 'g:unstaged' }).discardDir, undefined);
});

test('update: an ok fetch notice expires only while it is still shown', () => {
  const s = update(initialState, { type: 'fetchDone', notice: 'ok' });
  assert.equal(update(s, { type: 'noticeExpired', notice: 'ok' }).notice, '');
  const replaced = update(s, { type: 'notice', notice: 'other' });
  assert.equal(update(replaced, { type: 'noticeExpired', notice: 'ok' }).notice, 'other');
});

test('update: a history answer applies only to the latest load, even for the same file name', () => {
  const first = update(initialState, { type: 'historyOpen', file: 'a', notice: '…' });
  const second = run(first, { type: 'select', path: '/w/b' }, { type: 'historyOpen', file: 'a', notice: '…' });
  assert.ok(first.hist && second.hist);
  const answer = { type: 'historyLoaded', commits: [], truncated: false, notice: 'none' } as const;
  assert.equal(update(second, { ...answer, load: first.hist.load }), second);
  assert.equal(update(second, { ...answer, load: second.hist.load }).hist?.notice, 'none');
});

test('update: a branch list answer applies only to the latest load', () => {
  const first = run(initialState, { type: 'select', path: '/w/a' }, { type: 'branchesLoading' });
  const second = update(first, { type: 'branchesLoading' });
  const answer = { type: 'branchesLoaded', path: '/w/a', branches: [] } as const;
  assert.equal(update(second, { ...answer, load: first.branchesLoad }), second);
  assert.equal(update(second, { ...answer, load: second.branchesLoad }).branches.type, 'ready');
});

test('update: a pull request answer applies only to the latest load and the selected repo', () => {
  const first = run(initialState, { type: 'select', path: '/w/a' }, { type: 'prLoading' });
  const second = update(first, { type: 'prLoading' });
  const outcome = { ok: false, reason: 'no-pull-request', error: '' } as const;
  const answer = { type: 'prLoaded', path: '/w/a', outcome } as const;
  assert.equal(update(second, { ...answer, load: first.prLoad }), second);
  assert.equal(update(second, { ...answer, path: '/w/b', load: second.prLoad }), second);
  assert.deepEqual(update(second, { ...answer, load: second.prLoad }).pr, { type: 'ready', value: outcome });
});

test('update: a failed pull request reload keeps the earlier answer', () => {
  const s = run(initialState, { type: 'select', path: '/w/a' }, { type: 'prLoading' });
  const outcome = { ok: false, reason: 'gh-missing', error: '' } as const;
  const ready = update(s, { type: 'prLoaded', path: '/w/a', load: s.prLoad, outcome });
  const again = update(ready, { type: 'prLoading' });
  const failed = update(again, { type: 'prFailed', path: '/w/a', load: again.prLoad, failure: 'f', message: 'm' });
  assert.deepEqual(failed.pr, { type: 'ready', value: outcome });
  const first = update(s, { type: 'prFailed', path: '/w/a', load: s.prLoad, failure: 'f', message: 'boom' });
  assert.deepEqual(first.pr, { type: 'failed', message: 'boom' });
});

test('update: a failed scan keeps the listed repos and reports the failure', () => {
  const s = update(initialState, { type: 'scanned', scan: scan('/w/a') });
  const failed = update(s, { type: 'scanFailed', failure: 'boom' });
  assert.equal(failed.failure, 'boom');
  assert.deepEqual(failed.repos, s.repos);
});

test('update: a failed graph load stops loading and shows the notice, unless a newer load replaced it', () => {
  const first = update(initialState, { type: 'graphLoading', limit: 300, branch: '' });
  const second = update(first, { type: 'graphLoading', limit: 600, branch: '' });
  assert.ok(first.graph && second.graph);
  assert.equal(update(second, { type: 'graphFailed', load: first.graph.load, notice: 'late' }), second);
  const failed = update(second, { type: 'graphFailed', load: second.graph.load, notice: 'boom' });
  assert.equal(failed.graph?.loading, false);
  assert.equal(failed.graph?.notice, 'boom');
});

test('update: a failed history load shows the notice, unless a newer load replaced it', () => {
  const first = update(initialState, { type: 'historyOpen', file: 'a', notice: '…' });
  const second = update(first, { type: 'historyOpen', file: 'b', notice: '…' });
  assert.ok(first.hist && second.hist);
  assert.equal(update(second, { type: 'historyFailed', load: first.hist.load, notice: 'boom' }), second);
  assert.equal(update(second, { type: 'historyFailed', load: second.hist.load, notice: 'boom' }).hist?.notice, 'boom');
});

test('update: a commit is picked only in an open history', () => {
  const s = update(initialState, { type: 'historyOpen', file: 'a', notice: '' });
  assert.equal(update(s, { type: 'historyCommit', hash: 'h1' }).hist?.sel, 'h1');
  assert.equal(update(initialState, { type: 'historyCommit', hash: 'h1' }).hist, undefined);
});

test('update: the splitter ratio and the commit box height are remembered', () => {
  const s = run(
    initialState,
    { type: 'pref', values: { paneR: 0.3, reposR: 0.2 } },
    { type: 'commitHeight', height: '120px' },
  );
  assert.deepEqual([s.paneR, s.reposR], [0.3, 0.2]);
  assert.equal(s.commitHeight, '120px');
});

test('update: the given state is never changed', () => {
  const s = run(initialState, { type: 'scanned', scan: scan('/w/a') }, { type: 'select', path: '/w/a' });
  const before = structuredClone(s);
  run(
    s,
    { type: 'hide', paths: ['/w/a'], hide: true },
    { type: 'commitMessage', repo: '/w/a', text: 'msg' },
    { type: 'query', tab: 'changes', text: 'x' },
    { type: 'fetchRepo', path: '/w/a', running: true },
  );
  assert.deepEqual(s, before);
});

const grepResult = {
  files: [{ path: 'a', hits: [{ line: 1, text: 'x', cutStart: false, cutEnd: false }] }],
  truncated: false,
};
const contentMode = (query: string): PanelState =>
  run(
    initialState,
    { type: 'select', path: '/w/a' },
    { type: 'searchMode', tab: 'explorer', mode: 'content' },
    { type: 'query', tab: 'explorer', text: query },
  );

test('update: a content search runs only in content mode, with a query of two characters or more', () => {
  const started = update(contentMode(' needle '), { type: 'grepStart', tab: 'explorer' });
  assert.deepEqual(started.grep.explorer, { query: 'needle', load: started.lastId, result: { type: 'loading' } });
  assert.equal(started.grep.bookmarks, undefined);
  const short = contentMode('n');
  assert.equal(update(short, { type: 'grepStart', tab: 'explorer' }), short);
  const pathMode = run(contentMode('needle'), { type: 'searchMode', tab: 'explorer', mode: 'path' });
  assert.equal(update(pathMode, { type: 'grepStart', tab: 'explorer' }), pathMode);
});

test('update: only the answer to the latest content search of the selected repo applies', () => {
  const first = update(contentMode('needle'), { type: 'grepStart', tab: 'explorer' });
  const second = update(first, { type: 'grepStart', tab: 'explorer' });
  const answer = (s: PanelState, load: number, path = '/w/a') =>
    update(s, { type: 'grepLoaded', tab: 'explorer', path, load, value: grepResult });
  assert.equal(answer(second, first.lastId), second);
  assert.equal(answer(second, second.lastId, '/w/b'), second);
  assert.deepEqual(answer(second, second.lastId).grep.explorer?.result, { type: 'ready', value: grepResult });
  const failedAnswer = update(second, {
    type: 'grepFailed',
    tab: 'explorer',
    path: '/w/a',
    load: second.lastId,
    message: 'boom',
  });
  assert.deepEqual(failedAnswer.grep.explorer?.result, { type: 'failed', message: 'boom' });
});

test('update: running the same search again keeps the result on screen until the answer', () => {
  const first = update(contentMode('needle'), { type: 'grepStart', tab: 'explorer' });
  const done = update(first, {
    type: 'grepLoaded',
    tab: 'explorer',
    path: '/w/a',
    load: first.lastId,
    value: grepResult,
  });
  assert.equal(update(done, { type: 'grepStart', tab: 'explorer' }).grep.explorer?.result.type, 'ready');
  const other = run(done, { type: 'query', tab: 'explorer', text: 'other' }, { type: 'grepStart', tab: 'explorer' });
  assert.equal(other.grep.explorer?.result.type, 'loading');
});

test('update: clearing the query, switching the mode or picking another repo drops the content search', () => {
  const done = update(contentMode('needle'), { type: 'grepStart', tab: 'explorer' });
  assert.equal(update(done, { type: 'query', tab: 'explorer', text: ' ' }).grep.explorer, undefined);
  assert.notEqual(update(done, { type: 'query', tab: 'explorer', text: 'needl' }).grep.explorer, undefined);
  assert.equal(update(done, { type: 'searchMode', tab: 'explorer', mode: 'path' }).grep.explorer, undefined);
  assert.equal(update(done, { type: 'select', path: '/w/b' }).grep.explorer, undefined);
});

test('update: the undo question toggles, and goes away with another repo or a running write', () => {
  const asked = update(initialState, { type: 'undoAsk', repo: '/w/a' });
  assert.equal(asked.undoAsk, '/w/a');
  assert.equal(update(asked, { type: 'undoAsk', repo: '/w/a' }).undoAsk, undefined);
  assert.equal(update(asked, { type: 'select', path: '/w/b' }).undoAsk, undefined);
  assert.equal(update(asked, { type: 'committing', on: true }).undoAsk, undefined);
  assert.equal(update(asked, { type: 'undoing', on: true }).undoAsk, undefined);
});

test('update: the undone message fills an empty box but never replaces a draft', () => {
  const undone = { type: 'undone', repo: '/w/a', message: 'old' } as const;
  assert.equal(update(initialState, undone).commitMsg.get('/w/a'), 'old');
  const drafted = update(initialState, { type: 'commitMessage', repo: '/w/a', text: 'draft' });
  assert.equal(update(drafted, undone).commitMsg.get('/w/a'), 'draft');
});

test('update: showing a path in Changes filters by it and opens what was folded there', () => {
  const folded = ['g:staged', 't:/w/a:unstaged:src/', 't:/w/a:explorer:src/', 't:/w/b:unstaged:src/', 'bm:/w/a:src/'];
  const s = run(initialState, ...folded.map((key) => ({ type: 'section', key, closed: true }) as const));
  const next = update(s, { type: 'showInChanges', repo: '/w/a', path: 'src/auth/' });
  assert.equal(next.query.changes, 'src/auth/');
  assert.deepEqual([...next.closed], ['t:/w/a:explorer:src/', 't:/w/b:unstaged:src/', 'bm:/w/a:src/']);
});

const tree = { paths: ['a'], dirs: [], total: 1 };
const contentsOf = (path: string, load: number): Msg => ({
  type: 'contentsLoaded',
  path,
  load,
  value: { files: [file], tree },
});

test('update: each repo of the all bookmarks view takes only the answer to its latest load', () => {
  const first = update(initialState, { type: 'contentsLoading', paths: ['/w/a', '/w/b'] });
  const [a, b] = [first.repoContents['/w/a']!.load, first.repoContents['/w/b']!.load];
  const second = update(first, { type: 'contentsLoading', paths: ['/w/b'] });
  const next = run(second, contentsOf('/w/a', a), contentsOf('/w/b', b));
  assert.equal(next.repoContents['/w/a']!.contents.type, 'ready');
  assert.equal(next.repoContents['/w/b']!.contents.type, 'loading');
});

test('update: a failed reload of one repo keeps its rows and reports at the top', () => {
  const loading = update(initialState, { type: 'contentsLoading', paths: ['/w/a'] });
  const ready = update(loading, contentsOf('/w/a', loading.repoContents['/w/a']!.load));
  const again = update(ready, { type: 'contentsLoading', paths: ['/w/a'] });
  const load = again.repoContents['/w/a']!.load;
  const next = update(again, { type: 'contentsFailed', path: '/w/a', load, failure: 'f', message: 'm' });
  assert.equal(next.repoContents['/w/a']!.contents.type, 'ready');
  assert.equal(next.failure, 'f');
});

test('update: revoked trust drops what was read of the repo', () => {
  const loading = update(initialState, { type: 'contentsLoading', paths: ['/w/a', '/w/b'] });
  const next = update(loading, { type: 'trustRevoked', paths: ['/w/a'] });
  assert.deepEqual(Object.keys(next.repoContents), ['/w/b']);
});

test('repoChanges: the Repo pane knows the selected repo, the all bookmarks view each repo it read', () => {
  const selected = run(initialState, { type: 'select', path: '/w/a' }, { type: 'filesLoading' });
  const panes = update(selected, {
    type: 'filesLoaded',
    path: '/w/a',
    load: selected.filesLoad,
    value: { files: [file], total: 1 },
  });
  assert.deepEqual(repoChanges(panes, '/w/a'), [file]);
  assert.deepEqual(repoChanges(panes, '/w/b'), []);
  const view = run(
    panes,
    { type: 'pref', values: { allBookmarks: true } },
    { type: 'contentsLoading', paths: ['/w/b'] },
  );
  assert.deepEqual(repoChanges(view, '/w/a'), []);
  assert.deepEqual(repoChanges(update(view, contentsOf('/w/b', view.repoContents['/w/b']!.load)), '/w/b'), [file]);
});

const found: GrepResult = { files: [], truncated: false };
const viewSearch: Msg[] = [
  { type: 'allBookmarksSearchMode', mode: 'content' },
  { type: 'allBookmarksQuery', text: 'token' },
];

test('update: the content search of the all bookmarks view takes only the latest answer of each repo', () => {
  const first = run(initialState, ...viewSearch, { type: 'repoGrepStart', paths: ['/w/a'] });
  const old = first.repoGreps['/w/a']!.load;
  const second = update(first, { type: 'repoGrepStart', paths: ['/w/a'] });
  const late = update(second, { type: 'repoGrepLoaded', path: '/w/a', load: old, value: found });
  assert.equal(late.repoGreps['/w/a']!.result.type, 'loading');
});

test('update: emptying the box or leaving the content search drops the results of every repo', () => {
  const searched = run(initialState, ...viewSearch, { type: 'repoGrepStart', paths: ['/w/a', '/w/b'] });
  assert.deepEqual(update(searched, { type: 'allBookmarksQuery', text: ' ' }).repoGreps, {});
  assert.deepEqual(update(searched, { type: 'allBookmarksSearchMode', mode: 'path' }).repoGreps, {});
  const revoked = update(searched, { type: 'trustRevoked', paths: ['/w/a'] });
  assert.deepEqual(Object.keys(revoked.repoGreps), ['/w/b']);
});

test('model: a new repo search opens the folders closed in an earlier one, and keeps the others', () => {
  const s = [
    { type: 'section', key: 'r:a', closed: true },
    { type: 'section', key: 'rs:a', closed: true },
    { type: 'repoSearch', search: { type: 'open', query: 'a' } },
  ].reduce((state, m) => update(state, m as Msg), initialState);
  assert.deepEqual([...s.closed], ['r:a']);
});

test('model: each workspace keeps its own repo search', () => {
  const scan = (workspaceId: string): Msg => ({
    type: 'scanned',
    scan: {
      root: '/w',
      source: '',
      workspacePath: '/w',
      workspaceId,
      blocked: '',
      repos: [],
      skipped: [],
      tookMs: 1,
    },
  });
  const left = { scroll: 0, reposScroll: 0 };
  const run = (msgs: readonly Msg[]): PanelState => msgs.reduce(update, initialState);
  const msgs: readonly Msg[] = [scan('a'), { type: 'repoSearch', search: { type: 'open', query: 'x' } }, scan('b')];
  assert.deepEqual(run(msgs).repoSearch, { type: 'closed' });
  assert.deepEqual(run([...msgs, { type: 'switched', workspaceId: 'a', left }]).repoSearch, {
    type: 'open',
    query: 'x',
  });
});
