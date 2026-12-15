import assert from 'node:assert/strict';
import { test } from 'vitest';

import { parseWorktreesZ } from '../../src/core/git/safety';
import { removalPlan, worktreeRole } from '../../src/core/git/worktree';

const listed = parseWorktreesZ(
  [
    'worktree /r/main',
    'HEAD a',
    'branch refs/heads/main',
    '',
    'worktree /r/dev',
    'HEAD b',
    'branch refs/heads/dev',
    '',
    'worktree /r/gone',
    'HEAD c',
    'detached',
    'prunable gitdir file points to non-existent location',
    '',
    'worktree /r/feat',
    'HEAD d',
    'branch refs/heads/feat/x',
    '',
    'worktree /r/spike',
    'HEAD e',
    'detached',
    '',
    '',
  ].join('\0'),
);

test('worktreeRole: the first worktree git lists is the main one', () => {
  assert.equal(worktreeRole(listed, '/r/main'), 'main');
  assert.equal(worktreeRole(listed, '/r/feat'), 'linked');
  assert.equal(worktreeRole(listed, '/r/other'), undefined);
});

test('worktreeRole: a bare repository has no main worktree', () => {
  const bare = parseWorktreesZ(
    ['worktree /p/.bare', 'bare', '', 'worktree /p/a', 'HEAD a', 'detached', '', ''].join('\0'),
  );
  assert.equal(worktreeRole(bare, '/p/.bare'), undefined);
  assert.equal(worktreeRole(bare, '/p/a'), 'linked');
});

test('removalPlan: refuses the main worktree and one git does not list', () => {
  assert.deepEqual(removalPlan(listed, '/r/main'), { ok: false, error: 'main-worktree' });
  assert.deepEqual(removalPlan(listed, '/r/other'), { ok: false, error: 'not-listed' });
});

test('removalPlan: the branch of the worktree, and the other worktrees that still exist, main first', () => {
  assert.deepEqual(removalPlan(listed, '/r/feat'), {
    ok: true,
    value: { branch: 'feat/x', others: ['/r/main', '/r/dev', '/r/spike'] },
  });
  assert.deepEqual(removalPlan(listed, '/r/spike'), {
    ok: true,
    value: { branch: undefined, others: ['/r/main', '/r/dev', '/r/feat'] },
  });
});
