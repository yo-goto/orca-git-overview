import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { ChangedFile } from '../../src/protocol/protocol';

import { changesUnder, diffTarget, stagedState, stageTargets } from '../../src/core/repo/changes';

const change = (path: string, changeGroup: ChangedFile['changeGroup'], statusLetter = 'M'): ChangedFile => ({
  path,
  changeGroup,
  statusLetter,
});

const CHANGES = [
  change('docs/a.md', 'staged'),
  change('docs/a.md', 'unstaged'),
  change('docs/x/gone.md', 'unstaged', 'D'),
  change('docs/new.md', 'untracked', '?'),
  change('docs/clash.md', 'conflict', 'U'),
  change('docsy.md', 'unstaged'),
  change('sub/docs/b.md', 'unstaged'),
];

test('changesUnder: a folder takes what is inside it, a file only itself', () => {
  assert.deepEqual(changesUnder(CHANGES, 'docs/'), CHANGES.slice(0, 5));
  assert.deepEqual(changesUnder(CHANGES, 'docs/a.md'), CHANGES.slice(0, 2));
  assert.deepEqual(changesUnder(CHANGES, 'docs'), []);
  assert.deepEqual(changesUnder(CHANGES, ''), []);
});

test('stageTargets: splits by what can be done and leaves conflicts out', () => {
  assert.deepEqual(stageTargets(CHANGES, 'docs/'), {
    stage: [CHANGES[1], CHANGES[2], CHANGES[3]],
    unstage: [CHANGES[0]],
  });
  assert.deepEqual(stageTargets(CHANGES, 'docs/clash.md'), { stage: [], unstage: [] });
});

test('stagedState: tells whether all or only some of the changes of a file are staged', () => {
  assert.equal(stagedState(CHANGES, 'docs/a.md'), 'some');
  assert.equal(stagedState([CHANGES[0]!], 'docs/a.md'), 'all');
  assert.equal(stagedState(CHANGES, 'docs/new.md'), undefined);
  assert.equal(stagedState(CHANGES, 'docs/clash.md'), undefined);
  assert.equal(stagedState(CHANGES, 'clean.md'), undefined);
});

test('diffTarget: the change that is not staged wins, and a folder has none', () => {
  const staged: ChangedFile = { path: 'docs/a.md', statusLetter: 'M', changeGroup: 'staged' };
  const unstaged: ChangedFile = { path: 'docs/a.md', statusLetter: 'M', changeGroup: 'unstaged' };
  assert.equal(diffTarget([staged, unstaged], 'docs/a.md'), unstaged);
  assert.equal(diffTarget([staged], 'docs/a.md'), staged);
  assert.equal(diffTarget([unstaged], 'docs/b.md'), undefined);
  assert.equal(diffTarget([unstaged], 'docs/'), undefined);
});
