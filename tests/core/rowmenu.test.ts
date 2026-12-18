import assert from 'node:assert/strict';
import { test } from 'vitest';

import { menuBlocks } from '../../src/core/panel/rowmenu';

test('menu blocks follow open, git, other, create, destroy', () => {
  const offered = [
    'delete',
    'new-file',
    'bookmark',
    'send-to-agent',
    'show-in-changes',
    'unstage',
    'stage',
    'reveal',
    'native-diff',
    'diff',
    'new-folder',
  ] as const;
  assert.deepEqual(menuBlocks(offered), [
    ['diff', 'native-diff', 'reveal'],
    ['stage', 'unstage', 'show-in-changes'],
    ['send-to-agent', 'bookmark'],
    ['new-file', 'new-folder'],
    ['delete'],
  ]);
});

test('menu blocks leave out what is not offered and empty blocks', () => {
  assert.deepEqual(menuBlocks(['discard', 'history', 'open-file']), [['open-file', 'history'], ['discard']]);
  assert.deepEqual(menuBlocks([]), []);
});
