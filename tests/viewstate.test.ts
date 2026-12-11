import assert from 'node:assert/strict';
import { test } from 'node:test';

import { t } from '../core/i18n/i18n';
import { diffOpenNote, isShownBranch, openNote, rowDir } from '../core/panel/present';
import { historyShown } from '../core/repo/changes';

test('diffOpenNote: empty when it opened, otherwise the text of the reason with the path', () => {
  assert.equal(diffOpenNote({ opened: true }, '/w/a', t), '');
  assert.equal(
    diffOpenNote({ opened: false, reason: 'no-workspace' }, '/w/a', t),
    'No Orca workspace registered for /w/a',
  );
  assert.equal(
    diffOpenNote({ opened: false, reason: 'preview-dir-unsafe' }, '/w/a', t),
    '.repo-deck is a symlink or not a folder: preview refused',
  );
});

test('openNote: empty when it opened, otherwise the reason with the path', () => {
  assert.equal(openNote(true, 'reasonNoWorkspace', '/w/a', t), '');
  assert.equal(openNote(false, 'reasonNoWorkspace', '/w/a', t), 'No Orca workspace registered for /w/a');
});

test('historyShown: only for the selected entry of the file whose history is open', () => {
  const f = { path: 'a', group: 'unstaged' as const };
  assert.equal(historyShown({ file: 'a' }, f, f), true);
  assert.equal(historyShown({ file: 'b' }, f, f), false);
  assert.equal(historyShown({ file: 'a' }, { path: 'a', group: 'staged' }, f), false);
  assert.equal(historyShown(undefined, f, f), false);
});

test('isShownBranch: the current branch and the one waiting for confirmation', () => {
  const b = { name: 'main', remote: false, current: false };
  assert.equal(isShownBranch({ ...b, current: true }, undefined), true);
  assert.equal(isShownBranch(b, undefined), false);
  assert.equal(isShownBranch(b, b), true);
  assert.equal(isShownBranch(b, { ...b, remote: true }), false);
});

test('rowDir: the folder in flat lists, and where a renamed file came from', () => {
  assert.equal(rowDir('src/a/b.ts', false), 'src/a');
  assert.equal(rowDir('b.ts', false), '.');
  assert.equal(rowDir('src/b.ts', true), '');
  assert.equal(rowDir('src/b.ts', true, 'src/c.ts'), ' ← src/c.ts');
});
