import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { ReadableRepo } from '../../protocol/protocol';

import { t } from '../../core/i18n/i18n';
import {
  agentChoice,
  bulkTip,
  commitChoice,
  isCommitShortcut,
  repoCounts,
  sourceText,
  summaryChips,
} from '../../core/panel/present';
import { keepSelected } from '../../core/repo/changes';
import { lastSegment, losesSelection } from '../../core/repo/repotree';
import type { Summary } from '../../core/repo/summary';
import { statusOfCode } from '../../core/status';

const summary = (over: Partial<Summary>): Summary => ({
  total: 2,
  dirty: 0,
  behind: 0,
  ahead: 0,
  conflicts: 0,
  errors: 0,
  branches: 1,
  ...over,
});
const keys = (over: Partial<Summary>) => summaryChips(summary(over)).map((c) => c.key);

test('summaryChips: says "clean" only when nothing needs attention', () => {
  assert.deepEqual(keys({}), ['sumRepos', 'sumClean']);
  assert.deepEqual(keys({ total: 1, ahead: 1 }), ['sumRepos1', 'sumAhead', 'sumClean']);
  assert.deepEqual(keys({ total: 0, branches: 0 }), ['sumRepos']);
  assert.deepEqual(keys({ errors: 1, conflicts: 1, dirty: 1, behind: 1, branches: 2 }), [
    'sumRepos',
    'sumErrors',
    'sumConflicts',
    'sumDirty',
    'sumBehind',
    'sumBranches',
  ]);
});

test('repoCounts: one mark per kind of change, conflicts first', () => {
  const repo = { conflicts: 1, staged: 0, unstaged: 2, untracked: 3 } as ReadableRepo;
  assert.deepEqual(
    repoCounts(repo).map((c) => c.label),
    ['1 !', '2 M', '3 ?'],
  );
});

test('summaryChips: each chip carries the status that picks its color', () => {
  const statuses = (over: Partial<Summary>) =>
    Object.fromEntries(summaryChips(summary(over)).map((c) => [c.key, c.status]));
  assert.deepEqual(statuses({ errors: 1, conflicts: 1, dirty: 1, behind: 1, ahead: 1, branches: 2 }), {
    sumRepos: undefined,
    sumErrors: 'danger',
    sumConflicts: 'danger',
    sumDirty: 'warn',
    sumBehind: 'info',
    sumAhead: undefined,
    sumBranches: 'info',
  });
  assert.equal(statuses({}).sumClean, 'ok');
});

test('repoCounts: the status follows the kind of change, untracked has none', () => {
  const repo = { conflicts: 1, staged: 1, unstaged: 1, untracked: 1 } as ReadableRepo;
  assert.deepEqual(
    repoCounts(repo).map((c) => c.status),
    ['danger', 'ok', 'warn', undefined],
  );
});

test('statusOfCode: maps git status codes, and only those', () => {
  assert.deepEqual(['M', 'A', '?', 'D', 'R', 'C', 'U', 'T'].map(statusOfCode), [
    'warn',
    'ok',
    'ok',
    'danger',
    'info',
    'info',
    'conflict',
    'retyped',
  ]);
  assert.deepEqual(['', 'X', 'm', 'constructor'].map(statusOfCode), [undefined, undefined, undefined, undefined]);
});

test('sourceText: names the workspace', () => {
  assert.match(sourceText('workspace:demo', t), /demo/);
  assert.equal(sourceText('ambiguous', t), t('sourceAmbiguous'));
  assert.equal(sourceText('setting', t), t('sourceSetting'));
});

test('bulkTip: names the action and its reach', () => {
  assert.equal(bulkTip(false, 'all'), 'tipStageAll');
  assert.equal(bulkTip(true, 'folder'), 'tipUnstageFolder');
});

test('agentChoice: sends to the only agent, asks when there are several', () => {
  const agent = (terminalId: string) => ({ terminalId, state: 'done' });
  assert.deepEqual(agentChoice({ agents: [agent('a')], chats: 0 }), { kind: 'send', terminalId: 'a' });
  assert.deepEqual(agentChoice({ agents: [agent('a'), agent('b')], chats: 0 }), { kind: 'menu' });
  assert.deepEqual(agentChoice({ agents: [], chats: 1 }), { kind: 'note', key: 'chatsOnly' });
  assert.deepEqual(agentChoice({ agents: [], chats: 0 }), { kind: 'note', key: 'noAgents' });
});

test('commit: waits for a running commit, then needs staged files and a message', () => {
  assert.deepEqual(commitChoice({ staged: 1, message: 'feat: x', committing: true }), { kind: 'busy' });
  assert.deepEqual(commitChoice({ staged: 0, message: 'feat: x', committing: false }), {
    kind: 'note',
    key: 'commitNothing',
  });
  assert.deepEqual(commitChoice({ staged: 0, message: '', committing: false }), { kind: 'note', key: 'commitNothing' });
  assert.deepEqual(commitChoice({ staged: 2, message: ' \n ', committing: false }), {
    kind: 'note',
    key: 'commitEmpty',
  });
  assert.deepEqual(commitChoice({ staged: 2, message: 'feat: x', committing: false }), {
    kind: 'commit',
    message: 'feat: x',
  });
});

test('commit: Cmd or Ctrl with Enter is the shortcut', () => {
  assert.equal(isCommitShortcut({ key: 'Enter', metaKey: true, ctrlKey: false }), true);
  assert.equal(isCommitShortcut({ key: 'Enter', metaKey: false, ctrlKey: true }), true);
  assert.equal(isCommitShortcut({ key: 'Enter', metaKey: false, ctrlKey: false }), false);
});

test('keepSelected: a file that left its group is no longer selected', () => {
  const sel = { path: 'a', group: 'unstaged' as const };
  assert.deepEqual(keepSelected(sel, [{ ...sel, code: 'M' }]), sel);
  assert.equal(keepSelected(sel, [{ path: 'a', group: 'staged', code: 'M' }]), undefined);
});

test('losesSelection: hiding the selected repository closes it, unless hidden ones are shown', () => {
  assert.equal(losesSelection('/a', new Set(['/a']), false), true);
  assert.equal(losesSelection('/a', new Set(['/a']), true), false);
  assert.equal(losesSelection('/a', new Set(['/b']), false), false);
  assert.equal(losesSelection(undefined, new Set(['/a']), false), false);
  assert.equal(lastSegment('/x/y/'), 'y');
});
