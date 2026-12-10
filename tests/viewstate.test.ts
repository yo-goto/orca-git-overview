import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookmarksPlaceholder } from '../shared/bookmarks';
import { changesPlaceholder, historyShown } from '../shared/changes';
import { makeT } from '../shared/i18n';
import { isShownBranch, openNote, rowDir } from '../shared/present';

test('openNote: empty when it opened, otherwise the reason with the path', () => {
  const t = makeT('en');
  assert.equal(openNote(true, 'reasonNoWorkspace', '/w/a', t), '');
  assert.equal(openNote(false, 'reasonNoWorkspace', '/w/a', t), 'No Orca workspace registered for /w/a');
});

test('historyShown: only for the selected entry of the file whose history is open', () => {
  const f = { path: 'a', group: 'unstaged' as const };
  assert.equal(historyShown({ file: 'a' }, f, f), true);
  assert.equal(historyShown({ file: 'b' }, f, f), false);
  assert.equal(historyShown({ file: 'a' }, { path: 'a', group: 'staged' }, f), false);
  assert.equal(historyShown(null, f, f), false);
});

test('changesPlaceholder: loading and empty are told apart, and files hide both', () => {
  assert.equal(changesPlaceholder(true, 0), 'loading');
  assert.equal(changesPlaceholder(false, 0), 'noChanges');
  assert.equal(changesPlaceholder(true, 2), null);
});

test('bookmarksPlaceholder: no bookmarks wins over a tree still loading', () => {
  assert.equal(bookmarksPlaceholder(0, false), 'noBookmarks');
  assert.equal(bookmarksPlaceholder(1, false), 'loading');
  assert.equal(bookmarksPlaceholder(1, true), null);
});

test('isShownBranch: the current branch and the one waiting for confirmation', () => {
  const b = { name: 'main', remote: false, current: false };
  assert.equal(isShownBranch({ ...b, current: true }, null), true);
  assert.equal(isShownBranch(b, null), false);
  assert.equal(isShownBranch(b, b), true);
  assert.equal(isShownBranch(b, { ...b, remote: true }), false);
});

test('rowDir: the folder in flat lists, and where a renamed file came from', () => {
  assert.equal(rowDir('src/a/b.ts', false), 'src/a');
  assert.equal(rowDir('b.ts', false), '.');
  assert.equal(rowDir('src/b.ts', true), '');
  assert.equal(rowDir('src/b.ts', true, 'src/c.ts'), ' ← src/c.ts');
});
