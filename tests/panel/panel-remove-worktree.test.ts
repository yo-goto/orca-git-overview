import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import type { RemoveWorktreeOutcome, RepoStatus } from '../../src/protocol/protocol';

import { SCENARIOS } from '../../tools/preview/fixtures';

import { mountPanel, type MountedPanel } from './panel-harness';

// api and packages/ui (detached) are linked worktrees; web is a main worktree
const LINKED = new Set(['api', 'packages/ui']);
let panel: MountedPanel;
let removed = new Set<string>();
let answer: RemoveWorktreeOutcome = { ok: true, branch: undefined };

beforeAll(async () => {
  panel = await mountPanel(Window, 'changes', {
    'repos.list': () => {
      const base = SCENARIOS.changes.handlers['repos.list']!();
      return {
        ...base,
        repos: base.repos
          .filter((r) => !removed.has(r.path))
          .map((r): RepoStatus => (r.error === undefined ? { ...r, linkedWorktree: LINKED.has(r.name) } : r)),
      };
    },
    'worktree.remove': (input) => {
      if (answer.ok) removed = new Set([...removed, (input as { path: string }).path]);
      return answer;
    },
  });
});
afterAll(() => panel.close());

const doc = () => panel.document;
const button = (label: string): Element | null =>
  [...doc().querySelectorAll('button')].find((b) => b.textContent === label) ?? null;
const repoRow = (name: string): Element | undefined =>
  [...doc().querySelectorAll('.row.repo')].find((r) => r.querySelector('.fname')?.textContent === name);
const openActions = async (name: string): Promise<void> => {
  await panel.click(repoRow(name)?.querySelector('[aria-label="Repository actions"]') ?? null);
};
const dialog = (): Element | null => doc().querySelector('[role="dialog"]');
const ask = async (name: string): Promise<void> => {
  answer = { ok: true, branch: undefined };
  panel.calls.length = 0;
  await openActions(name);
  await panel.click(button('Remove worktree…'));
};

test('panel: Remove worktree is offered for a linked worktree only', async () => {
  await openActions('web');
  assert.equal(button('Remove worktree…') === null, true);
  assert.ok(button('Untrust…'));
  await openActions('api');
  assert.ok(button('Remove worktree…'));
});

test('panel: Cancel removes nothing', async () => {
  await ask('api');
  assert.match(dialog()?.textContent ?? '', /\/api/);
  await panel.click(button('Cancel'));
  assert.equal(dialog() === null, true);
  assert.deepEqual(panel.requests('worktree.remove'), []);
});

test('panel: a git refusal stays in the dialog and the user can retry', async () => {
  await ask('api');
  answer = { ok: false, error: "'/Users/dev/work/api' contains modified or untracked files" };
  await panel.click(button('Remove'));
  assert.match(dialog()?.querySelector('[role="alert"]')?.textContent ?? '', /contains modified or untracked files/);
  assert.equal(dialog()?.querySelector<HTMLButtonElement>('.danger')?.disabled, false);
  assert.ok(repoRow('api'));
  await panel.click(button('Cancel'));
});

test('panel: a detached worktree has no branch to delete', async () => {
  await ask('ui');
  assert.equal(dialog()?.querySelector('input[type="checkbox"]') === null, true);
  await panel.click(button('Cancel'));
});

test('panel: the branch is kept unless asked; when git keeps it, the dialog says why before closing', async () => {
  await ask('api');
  const box = dialog()?.querySelector('input[type="checkbox"]') ?? null;
  assert.match(box?.parentElement?.textContent ?? '', /Also delete branch feat\/auth-refresh \(only if merged\)/);
  await panel.click(box);
  answer = { ok: true, branch: { deleted: false, reason: "the branch 'feat/auth-refresh' is not fully merged" } };
  await panel.click(button('Remove'));
  assert.deepEqual(panel.requests('worktree.remove'), [{ path: '/Users/dev/work/api', deleteBranch: true }]);
  assert.match(
    dialog()?.textContent ?? '',
    /Branch feat\/auth-refresh was kept: the branch 'feat\/auth-refresh' is not fully merged/,
  );
  assert.equal(panel.requests('repos.list').length, 1);
  assert.equal(repoRow('api') === undefined, true);
  await panel.click(button('Close'));
  assert.equal(dialog() === null, true);
});

test('panel: removing without the branch closes the dialog and reads the repos again', async () => {
  await ask('ui');
  await panel.click(button('Remove'));
  assert.deepEqual(panel.requests('worktree.remove'), [{ path: '/Users/dev/work/packages/ui', deleteBranch: false }]);
  assert.equal(dialog() === null, true);
  assert.equal(panel.requests('repos.list').length, 1);
  assert.equal(repoRow('ui') === undefined, true);
});
