import assert from 'node:assert/strict';
import { test } from 'node:test';

import { entryKind, newEntryPath, targetDir } from '../core/repo/newentry';

test('targetDir: a folder is its own target, a file targets its folder, the root is empty', () => {
  assert.equal(targetDir('src/lib/'), 'src/lib/');
  assert.equal(targetDir('src/lib/a.ts'), 'src/lib/');
  assert.equal(targetDir('README.md'), '');
  assert.equal(targetDir(''), '');
});

test('newEntryPath: joins the name to the folder, trimming spaces and a trailing slash', () => {
  assert.deepEqual(newEntryPath('src/', ' a.ts '), { ok: true, path: 'src/a.ts' });
  assert.deepEqual(newEntryPath('', 'docs/'), { ok: true, path: 'docs' });
});

test('newEntryPath: nested names create the folders in between', () => {
  assert.deepEqual(newEntryPath('src/', 'lib/util.ts'), { ok: true, path: 'src/lib/util.ts' });
});

test('newEntryPath: an empty name is refused', () => {
  assert.deepEqual(newEntryPath('src/', '   '), { ok: false, problem: 'empty' });
});

test('newEntryPath: names that leave the folder or are not plain are refused', () => {
  for (const name of ['../x', 'a/../b', './a', '/etc/x', 'a//b', 'a\\b', 'a\0b', '..'])
    assert.deepEqual(newEntryPath('src/', name), { ok: false, problem: 'invalid' }, name);
});

test('newEntryPath: nothing is created inside a .git folder', () => {
  assert.deepEqual(newEntryPath('', '.git/hooks/x'), { ok: false, problem: 'git' });
  assert.deepEqual(newEntryPath('sub/', '.GIT'), { ok: false, problem: 'git' });
  assert.deepEqual(newEntryPath('.git/', 'x'), { ok: false, problem: 'git' });
});

test('entryKind: a trailing slash makes a folder, otherwise the chosen kind', () => {
  assert.equal(entryKind('notes/', 'file'), 'dir');
  assert.equal(entryKind(' notes/ ', 'file'), 'dir');
  assert.equal(entryKind('a/b.md', 'file'), 'file');
  assert.equal(entryKind('notes', 'dir'), 'dir');
});
