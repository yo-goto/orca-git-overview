import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { test } from 'vitest';

import { folder, git, mount, repo, write } from './worker-harness';

const worktrees = (dir: string): string[] =>
  git(dir, 'worktree', 'list', '--porcelain')
    .split('\n')
    .filter((l) => l.startsWith('worktree '))
    .map((l) => l.slice(9));
const branchExists = (dir: string, name: string): boolean => git(dir, 'branch', '--list', name) !== '';

/** A main worktree `main`, a `dev` worktree, and linked worktrees beside them. */
const project = (): { main: string; dev: string; add: (name: string) => string } => {
  const dir = folder();
  const main = repo(join(dir, 'main'));
  const dev = join(dir, 'dev');
  git(main, 'worktree', 'add', '-q', '-b', 'dev', dev);
  const add = (name: string): string => {
    const path = join(dir, name);
    git(main, 'worktree', 'add', '-q', '-b', name, path, 'dev');
    return path;
  };
  return { main, dev, add };
};

test('worktree.remove: removes a linked worktree and keeps its branch unless asked, but never the main worktree', async () => {
  const { main, add } = project();
  const feat = add('feat');
  const w = await mount(main);
  const scan = await w.request('repos.list');
  assert.deepEqual(
    scan.repos.map((r) => [r.name, r.error === undefined && r.linkedWorktree]),
    [
      ['main', false],
      ['dev', true],
      ['feat', true],
    ],
  );

  assert.deepEqual(await w.request('worktree.remove', { path: feat, deleteBranch: false }), {
    ok: true,
    branch: undefined,
  });
  assert.ok(!worktrees(main).includes(feat));
  assert.equal(existsSync(feat), false);
  assert.ok(branchExists(main, 'feat'));

  await assert.rejects(w.request('worktree.remove', { path: main, deleteBranch: true }), /main worktree/);
  assert.ok(worktrees(main).includes(main));
});

test('worktree.remove: deletes the branch only when merged, also when merged only into dev, and says why it kept one', async () => {
  const { main, dev, add } = project();
  const merged = add('merged');
  write(merged, 'm.txt', 'm\n');
  git(merged, 'add', '.');
  git(merged, 'commit', '-q', '-m', 'merged work');
  git(dev, 'merge', '-q', '--ff-only', 'merged');
  const wip = add('wip');
  write(wip, 'w.txt', 'w\n');
  git(wip, 'add', '.');
  git(wip, 'commit', '-q', '-m', 'unmerged work');
  const w = await mount(main);
  await w.request('repos.list');

  assert.deepEqual(await w.request('worktree.remove', { path: merged, deleteBranch: true }), {
    ok: true,
    branch: { deleted: true },
  });
  assert.equal(branchExists(main, 'merged'), false);

  const kept = await w.request('worktree.remove', { path: wip, deleteBranch: true });
  assert.equal(kept.ok && kept.branch?.deleted, false);
  assert.match(kept.ok && kept.branch?.deleted === false ? kept.branch.reason : '', /not fully merged/);
  assert.ok(!worktrees(main).includes(wip));
  assert.ok(branchExists(main, 'wip'));
});

test('worktree.remove: a detached worktree has no branch to delete', async () => {
  const { main, add } = project();
  const spike = add('spike');
  git(spike, 'switch', '-q', '--detach');
  const w = await mount(main);
  await w.request('repos.list');

  assert.deepEqual(await w.request('worktree.remove', { path: spike, deleteBranch: true }), {
    ok: true,
    branch: undefined,
  });
  assert.ok(branchExists(main, 'spike'));
});

test('worktree.remove: never forces, so local changes, untracked files and a lock keep the worktree', async () => {
  const { main, add } = project();
  const changed = add('changed');
  write(changed, 'a.txt', 'changed\n');
  const untracked = add('untracked');
  write(untracked, 'new.txt', 'new\n');
  const locked = add('locked');
  git(main, 'worktree', 'lock', locked);
  const w = await mount(main);
  await w.request('repos.list');

  for (const path of [changed, untracked]) {
    const res = await w.request('worktree.remove', { path, deleteBranch: true });
    assert.match(res.ok ? '' : res.error, /contains modified or untracked files/);
    assert.ok(worktrees(main).includes(path));
    assert.ok(branchExists(main, basename(path)));
  }
  assert.deepEqual(await w.request('worktree.remove', { path: locked, deleteBranch: true }), {
    ok: false,
    error: "cannot remove a locked working tree; use 'remove -f -f' to override or unlock first",
  });
  assert.ok(worktrees(main).includes(locked));
  assert.equal(readFileSync(join(changed, 'a.txt'), 'utf8'), 'changed\n');
});

test('worktree.remove: refuses a worktree the scan did not accept', async () => {
  const { main } = project();
  const other = project();
  const elsewhere = other.add('elsewhere');
  const w = await mount(main);
  await w.request('repos.list');
  await assert.rejects(w.request('worktree.remove', { path: elsewhere, deleteBranch: false }), /invalid repository/);
  assert.ok(existsSync(elsewhere));
});
