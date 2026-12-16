import assert from 'node:assert/strict';
import { test } from 'vitest';

import { DEFAULT_SORTS } from '../../src/core/panel/listquery';
import { parsePrefs, parseViewSettings, usesTree } from '../../src/core/panel/prefs';

const defaults = {
  onlyDirty: false,
  hidden: [],
  skipSeen: [],
  repoView: 'tree',
  fileView: 'tree',
  tab: 'changes',
  tabOrder: ['explorer', 'bookmarks', 'changes', 'branches', 'graph', 'pr'],
  graphRemotes: true,
  bookmarks: {},
  bookmarksChanged: false,
  changesBookmarked: false,
  allBookmarks: false,
  sort: DEFAULT_SORTS,
  reposR: 0.4,
  paneR: 0.55,
  selected: undefined,
  scroll: undefined,
  reposScroll: undefined,
  closed: [],
};

test('parsePrefs: nothing saved gives the defaults', () => {
  assert.deepEqual(parsePrefs({}), defaults);
});

test('parsePrefs: restores what was saved', () => {
  const saved = {
    onlyDirty: true,
    hidden: ['/a'],
    skipSeen: ['k'],
    repoView: 'flat',
    fileView: 'flat',
    tab: 'graph',
    tabOrder: ['graph', 'branches', 'changes', 'bookmarks', 'explorer'],
    graphRemotes: false,
    bookmarks: { '/b': ['src/'] },
    bookmarksChanged: true,
    changesBookmarked: true,
    allBookmarks: true,
    reposR: 0.2,
    paneR: 0.3,
    sort: { changes: 'status', explorer: 'name', bookmarks: 'ext' },
    view: { selected: '/b', scroll: 12, reposScroll: 7, closed: ['g:staged'] },
  };
  const { view, ...rest } = saved;
  assert.deepEqual(parsePrefs(saved), { ...rest, ...view, tabOrder: [...saved.tabOrder, 'pr'] });
});

test('parsePrefs: ignores values of the wrong shape', () => {
  const bad = {
    bookmarks: ['x'],
    bookmarksChanged: 'yes',
    changesBookmarked: 'yes',
    allBookmarks: 'yes',
    onlyDirty: 'yes',
    hidden: [1],
    skipSeen: 'k',
    tab: 'nope',
    reposR: 0,
    paneR: 5,
    view: { scroll: '1', closed: 'x' },
  };
  assert.deepEqual(parsePrefs(bad), defaults);
});

test('parseViewSettings: unknown values fall back to the defaults', () => {
  assert.deepEqual(parseViewSettings({}), {
    prEnabled: true,
    changesLayout: 'vscode',
    clickOpens: false,
    fileIcons: false,
    bookmarkPathDisplay: 'start',
  });
  assert.deepEqual(parseViewSettings({ changesLayout: 'split', changesClick: 'open', fileIcons: 'material' }), {
    prEnabled: true,
    changesLayout: 'split',
    clickOpens: true,
    fileIcons: true,
    bookmarkPathDisplay: 'start',
  });
});

test('parsePrefs: reopens the Bookmarks tab', () => {
  assert.equal(parsePrefs({ tab: 'bookmarks' }).tab, 'bookmarks');
});

test('usesTree: the Explorer and Bookmarks tabs need the file list', () => {
  const tabs = ['explorer', 'bookmarks', 'changes', 'branches', 'graph', 'pr'] as const;
  assert.deepEqual(tabs.filter(usesTree), ['explorer', 'bookmarks']);
});

test('parsePrefs: ignores stored view values of the wrong type', () => {
  const p = parsePrefs({ tab: 'nope', view: { selected: 5, scroll: '3', closed: ['a', 1, null] } });
  assert.deepEqual([p.tab, p.selected, p.scroll, p.closed], ['changes', undefined, undefined, ['a']]);
});

test('the display of bookmark paths is one of the three offered, the front cut off by default', () => {
  assert.equal(parseViewSettings({ bookmarkPathDisplay: 'middle' }).bookmarkPathDisplay, 'middle');
  assert.equal(parseViewSettings({ bookmarkPathDisplay: 'initials' }).bookmarkPathDisplay, 'initials');
  assert.equal(parseViewSettings({ bookmarkPathDisplay: 'end' }).bookmarkPathDisplay, 'start');
});

test('parseViewSettings: PR support can be turned off', () => {
  assert.equal(parseViewSettings({ pullRequests: 'off' }).prEnabled, false);
});
