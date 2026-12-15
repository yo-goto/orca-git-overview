import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { ReadableRepo, RepoStatus, UnreadableRepo } from '../../src/protocol/protocol';

import { repoRowView, type RepoRowContext } from '../../src/core/panel/repo-row';

const count = fc.nat({ max: 5 });
const text = fc.stringMatching(/^[a-zA-Z0-9._-]{1,8}$/);

const readable: fc.Arbitrary<ReadableRepo> = fc.record(
  {
    name: fc.array(text, { minLength: 1, maxLength: 3 }).map((parts) => parts.join('/')),
    path: text,
    branch: text,
    detached: fc.boolean(),
    upstream: text,
    ahead: count,
    behind: count,
    staged: count,
    unstaged: count,
    untracked: count,
    conflicts: count,
    stash: count,
    lastCommitSubject: fc.constant(''),
    linkedWorktree: fc.boolean(),
  },
  {
    requiredKeys: [
      'name',
      'path',
      'branch',
      'detached',
      'ahead',
      'behind',
      'staged',
      'unstaged',
      'untracked',
      'conflicts',
      'stash',
      'lastCommitSubject',
      'linkedWorktree',
    ],
  },
);

const unreadable: fc.Arbitrary<UnreadableRepo> = fc.record({
  name: text,
  path: text,
  error: fc.array(text, { minLength: 1, maxLength: 3 }).map((lines) => lines.join('\n')),
});

const repos: fc.Arbitrary<RepoStatus> = fc.oneof(readable, unreadable);

const contexts = (paths: readonly string[]): fc.Arbitrary<RepoRowContext> =>
  fc.record({
    selected: fc.option(fc.constantFrom(...paths, 'elsewhere'), { nil: undefined }),
    hidden: fc.subarray([...paths]).map((p) => new Set(p)),
    fetching: fc.subarray([...paths]).map((p) => new Set(p)),
  });

const cases = repos.chain((repo) => fc.tuple(fc.constant(repo), fc.boolean(), contexts([repo.path])));

test('invariant: repo-row-error-excludes-status: an unreadable repo shows an error line and nothing of a readable one', () => {
  fc.assert(
    fc.property(cases, ([repo, tree, context]) => {
      const view = repoRowView(repo, tree, context);
      assert.equal(view.statusLine.type === 'error', repo.error !== undefined);
      if (repo.error !== undefined) assert.equal(view.arrows, undefined);
    }),
  );
});

test('invariant: repo-row-spinner-iff-fetching: the spinner replaces the dot exactly while the repo is being fetched', () => {
  fc.assert(
    fc.property(cases, ([repo, tree, context]) => {
      const view = repoRowView(repo, tree, context);
      assert.equal(view.lead.type === 'spinner', context.fetching.has(repo.path));
    }),
  );
});

test('invariant: repo-row-flags-follow-state: current, hidden and the hide tip follow the selection and the hidden set', () => {
  fc.assert(
    fc.property(cases, ([repo, tree, context]) => {
      const view = repoRowView(repo, tree, context);
      assert.equal(view.current, context.selected === repo.path);
      assert.equal(view.hidden, context.hidden.has(repo.path));
      assert.equal(view.hideTip, view.hidden ? 'tipUnhideRepo' : 'tipHideRepo');
    }),
  );
});

test('invariant: repo-row-name-title-is-full-name: the tree shows the last segment of the name, and the title keeps all of it', () => {
  fc.assert(
    fc.property(cases, ([repo, tree, context]) => {
      const { name } = repoRowView(repo, tree, context);
      if (!tree) return assert.deepEqual(name, { text: repo.name, title: undefined });
      assert.equal(name.title, repo.name);
      assert.ok(repo.name.endsWith(name.text));
      assert.ok(!name.text.includes('/'));
    }),
  );
});

test('invariant: repo-row-arrows-iff-out-of-sync: arrows show exactly when a readable repo is ahead or behind', () => {
  fc.assert(
    fc.property(cases, ([repo, tree, context]) => {
      const { arrows } = repoRowView(repo, tree, context);
      const outOfSync = repo.error === undefined && repo.ahead + repo.behind > 0;
      assert.equal(arrows !== undefined, outOfSync);
      if (arrows && repo.error === undefined)
        assert.deepEqual([arrows.ahead, arrows.behind], [repo.ahead, repo.behind]);
    }),
  );
});

test('invariant: repo-row-detached-never-lacks-upstream: a detached HEAD is never reported as lacking an upstream', () => {
  fc.assert(
    fc.property(cases, ([repo, tree, context]) => {
      const { statusLine } = repoRowView(repo, tree, context);
      if (statusLine.type !== 'status') return;
      assert.equal(statusLine.branch.type === 'detached', repo.error === undefined && repo.detached);
      if (statusLine.branch.type === 'detached') assert.equal(statusLine.noUpstream, false);
    }),
  );
});
