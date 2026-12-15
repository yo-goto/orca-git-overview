import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { ReadableRepo } from '../../src/protocol/protocol';

import { emptyReason, repoState, shownRepos } from '../../src/core/repo/repotree';

const repo = (name: string, over: Partial<ReadableRepo> = {}): ReadableRepo => ({
  name,
  path: `/w/${name}`,
  branch: 'main',
  detached: false,
  ahead: 0,
  behind: 0,
  staged: 0,
  unstaged: 0,
  untracked: 0,
  conflicts: 0,
  stash: 0,
  lastCommitSubject: '',
  linkedWorktree: false,
  ...over,
});

const repos = [repo('clean'), repo('one', { unstaged: 1 }), repo('two', { staged: 2 })];
const names = (opts: { hidden?: string[]; showHidden?: boolean; onlyDirty?: boolean }) =>
  shownRepos(repos, {
    hidden: new Set(opts.hidden),
    showHidden: opts.showHidden ?? false,
    onlyDirty: opts.onlyDirty ?? false,
  }).map((r) => r.name);

test('shownRepos: most changed first, hidden ones only when asked for', () => {
  assert.deepEqual(names({}), ['two', 'one', 'clean']);
  assert.deepEqual(names({ hidden: ['/w/two'] }), ['one', 'clean']);
  assert.deepEqual(names({ hidden: ['/w/two'], showHidden: true }), ['two', 'one', 'clean']);
});

test('shownRepos: "only with changes" drops clean repositories', () => {
  assert.deepEqual(names({ onlyDirty: true }), ['two', 'one']);
});

test('emptyReason: the trust block wins over everything else', () => {
  const scan = { blocked: '', root: '/w', source: 'setting', skipped: [] as { reason: string }[] };
  assert.equal(emptyReason(scan), 'noRepos');
  assert.equal(emptyReason({ ...scan, blocked: 'no-trusted-dirs' }), 'noTrustedDirs');
  assert.equal(emptyReason({ ...scan, blocked: 'root-untrusted' }), 'rootUntrusted');
  assert.equal(emptyReason({ ...scan, root: '', source: 'ambiguous' }), 'sourceAmbiguous');
  assert.equal(emptyReason({ ...scan, skipped: [{ reason: 'outside-trusted' }] }), 'noTrustedRepos');
  assert.equal(emptyReason({ ...scan, skipped: [{ reason: 'trust-revoked' }] }), 'revokedRepos');
  assert.equal(emptyReason({ ...scan, skipped: [{ reason: 'risky-config' }] }), 'noRepos');
});

test('repoState: errors, then conflicts, then changes, then being behind', () => {
  assert.equal(repoState({ name: 'a', path: '/w/a', error: 'x' }), 'err');
  assert.equal(repoState(repo('a', { conflicts: 1, unstaged: 1 })), 'danger');
  assert.equal(repoState(repo('a', { untracked: 1, behind: 1 })), 'warn');
  assert.equal(repoState(repo('a', { behind: 1 })), 'info');
  assert.equal(repoState(repo('a', { ahead: 1 })), 'ok');
});
