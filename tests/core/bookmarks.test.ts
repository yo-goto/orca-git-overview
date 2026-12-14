import assert from 'node:assert/strict';
import { test } from 'vitest';

import {
  bookmarkedRepos,
  bookmarkViews,
  parseBookmarks,
  toggleBookmark,
  toggleRepoBookmark,
} from '../../src/core/repo/bookmarks';
import type { ExplorerFile } from '../../src/core/repo/explorer';

const file = (path: string, statusLetter?: string): ExplorerFile => ({ path, statusLetter });

test('toggleBookmark: adds a missing path and keeps the list sorted', () => {
  assert.deepEqual(toggleBookmark(['src/', 'docs/b.md'], 'docs/'), ['docs/', 'docs/b.md', 'src/']);
});

test('toggleBookmark: removes a bookmarked path', () => {
  assert.deepEqual(toggleBookmark(['docs/', 'a.md'], 'docs/'), ['a.md']);
});

test('parseBookmarks: keeps string lists per repo and drops anything else', () => {
  assert.deepEqual(parseBookmarks({ '/r': ['a.md', 3, 'docs/'], '/s': 'x', '/t': [] }), { '/r': ['a.md', 'docs/'] });
  assert.deepEqual(parseBookmarks(null), {});
  assert.deepEqual(parseBookmarks(['a']), {});
});

test('bookmarkViews: a folder bookmark lists its files and takes their strongest statusLetter', () => {
  const files = [file('docs/a.md'), file('docs/x/b.md', 'M'), file('docs/x/c.md', '?'), file('docsy.md', 'A')];
  assert.deepEqual(bookmarkViews(['docs/'], { files }, false), [
    { path: 'docs/', dir: true, missing: false, statusLetter: '?', files: files.slice(0, 3) },
  ]);
});

test('bookmarkViews: a file bookmark shows that file with its statusLetter', () => {
  assert.deepEqual(bookmarkViews(['a.md'], { files: [file('a.md', 'M'), file('b.md')] }, false), [
    { path: 'a.md', dir: false, missing: false, statusLetter: 'M', files: [file('a.md', 'M')] },
  ]);
});

test('bookmarkViews: a bookmark whose path is gone is marked missing', () => {
  assert.deepEqual(bookmarkViews(['gone/', 'gone.md'], { files: [file('a.md')] }, false), [
    { path: 'gone/', dir: true, missing: true, statusLetter: undefined, files: [] },
    { path: 'gone.md', dir: false, missing: true, statusLetter: undefined, files: [] },
  ]);
});

test('bookmarkViews: only changed keeps changed files, clean folders stay with no files, clean files go', () => {
  const files = [file('docs/a.md'), file('docs/b.md', 'M'), file('src/c.ts'), file('d.md')];
  assert.deepEqual(bookmarkViews(['d.md', 'docs/', 'src/'], { files }, true), [
    { path: 'docs/', dir: true, missing: false, statusLetter: 'M', files: [file('docs/b.md', 'M')] },
    { path: 'src/', dir: true, missing: false, statusLetter: undefined, files: [] },
  ]);
});

test('bookmarkViews: only changed still shows a missing bookmark so it can be removed', () => {
  assert.deepEqual(bookmarkViews(['gone.md'], { files: [] }, true), [
    { path: 'gone.md', dir: false, missing: true, statusLetter: undefined, files: [] },
  ]);
});

test('toggleRepoBookmark: changes only that repository and drops it with its last bookmark', () => {
  const all = { '/r': ['a.md'], '/s': ['b.md'] };
  assert.deepEqual(toggleRepoBookmark(all, '/r', 'docs/'), { '/r': ['a.md', 'docs/'], '/s': ['b.md'] });
  assert.deepEqual(toggleRepoBookmark(all, '/r', 'a.md'), { '/s': ['b.md'] });
  assert.deepEqual(toggleRepoBookmark({}, '/r', 'a.md'), { '/r': ['a.md'] });
  assert.deepEqual(all, { '/r': ['a.md'], '/s': ['b.md'] });
});

test('bookmarkViews: a bookmarked empty folder is not missing', () => {
  assert.deepEqual(bookmarkViews(['empty/', 'gone/'], { files: [file('a.md')], dirs: ['empty/', 'gone2/'] }, false), [
    { path: 'empty/', dir: true, missing: false, statusLetter: undefined, files: [] },
    { path: 'gone/', dir: true, missing: true, statusLetter: undefined, files: [] },
  ]);
});

test('bookmarkedRepos: the repos with a bookmark that are not hidden, in the order of the list', () => {
  const repos = [{ path: '/c' }, { path: '/a' }, { path: '/b' }, { path: '/d' }];
  const all = { '/a': ['x'], '/b': ['x'], '/c': ['x'], '/d': [], '/gone': ['x'] };
  assert.deepEqual(bookmarkedRepos(repos, new Set(['/b']), all), [{ path: '/c' }, { path: '/a' }]);
});
