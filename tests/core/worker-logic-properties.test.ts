import fc from 'fast-check';
import assert from 'node:assert/strict';
import { posix } from 'node:path';
import { test } from 'vitest';

import type { ChangedFile, ChangeGroup } from '../../src/protocol/protocol';

import { isStaleTmp, MAX_PREVIEWS, parseDiffTabs, previewName, previewsToPrune } from '../../src/core/diff/preview';
import { graphScope, isRefName, switchArgs, switchedName } from '../../src/core/git/args';
import { parseCommitShow, parseNameStatus } from '../../src/core/git/parse';
import { agentTargetsOf, type ListedAgent } from '../../src/core/repo/agents';
import { capChanges } from '../../src/core/repo/changes';
import { deepestContaining, isWithin } from '../../src/core/repo/workspace';

const CHANGE_GROUPS: readonly ChangeGroup[] = ['conflict', 'staged', 'unstaged', 'untracked'];
const changed = fc.record<ChangedFile>({
  path: fc.string({ minLength: 1, maxLength: 6 }),
  statusLetter: fc.constantFrom('M', 'A', 'D'),
  changeGroup: fc.constantFrom(...CHANGE_GROUPS),
});

test('invariant: cap-changes-keeps-first-per-group: capChanges: keeps the first files of each change group in order, up to the cap', () => {
  fc.assert(
    fc.property(fc.array(changed, { maxLength: 20 }), fc.nat(25), (files, max) => {
      const res = capChanges(files, max);
      assert.equal(res.total, files.length);
      assert.deepEqual(res.files, CHANGE_GROUPS.flatMap((g) => files.filter((f) => f.changeGroup === g)).slice(0, max));
    }),
  );
});

const dir = fc.array(fc.constantFrom('a', 'b', 'c'), { maxLength: 4 }).map((segments) => `/${segments.join('/')}`);
const isAbsolute = (p: string): boolean => posix.isAbsolute(p);

test('invariant: deepest-containing-folder: deepestContaining: picks a folder that contains the target, and no deeper one exists', () => {
  fc.assert(
    fc.property(fc.array(dir, { maxLength: 6 }), dir, (folders, target) => {
      const matches = folders.map((folder) => ({ folder, rel: posix.relative(folder, target) }));
      const contains = (folder: string): boolean =>
        target === folder || target.startsWith(folder === '/' ? '/' : `${folder}/`);
      const best = deepestContaining(matches, isAbsolute);
      const holding = folders.filter(contains);
      if (best === undefined) return assert.deepEqual(holding, []);
      assert.ok(contains(best.folder));
      assert.equal(best.folder.length, Math.max(...holding.map((f) => f.length)));
      assert.ok(isWithin(best.rel, isAbsolute));
    }),
  );
});

const maybe = fc.option(fc.string({ maxLength: 4 }), { nil: undefined });
const agent = fc.record<ListedAgent>({ terminalId: maybe, title: maybe, agent: maybe, state: fc.string() });

test('invariant: agent-targets-or-chats: agentTargetsOf: every agent is either a target or a chat, and targets have no undefined values', () => {
  fc.assert(
    fc.property(fc.array(agent, { maxLength: 8 }), (agents) => {
      const res = agentTargetsOf(agents);
      assert.equal(res.agents.length + res.chats, agents.length);
      assert.deepEqual(
        res.agents.map((a) => a.terminalId),
        agents.flatMap((a) => (a.terminalId !== undefined && a.terminalId !== '' ? [a.terminalId] : [])),
      );
      assert.deepEqual(JSON.parse(JSON.stringify(res)), res);
    }),
  );
});

test('invariant: commit-show-parse-reads-back: parseCommitShow: reads back the message and the files git joined', () => {
  const line = fc.tuple(fc.constantFrom('M', 'A', 'D'), fc.stringMatching(/^[\w./-]{1,8}$/));
  const body = fc.string().filter((s) => !s.includes('\x01'));
  fc.assert(
    fc.property(body, fc.array(line, { maxLength: 5 }), (message, lines) => {
      const files = lines.map(([statusLetter, path]) => `${statusLetter}\t${path}`).join('\n');
      const res = parseCommitShow(`\x01${message}\x01\n${files}\n`);
      assert.equal(res.body, message.trim());
      assert.deepEqual(res.files, parseNameStatus(files));
    }),
  );
});

test('invariant: switch-args-branch-after-double-dash: switchArgs: the branch is always one argument after --, never an option', () => {
  fc.assert(
    fc.property(fc.string().filter(isRefName), fc.boolean(), (branch, remote) => {
      const args = switchArgs(branch, remote);
      assert.equal(args.at(-2), '--');
      assert.equal(args.at(-1), remote ? `refs/remotes/${branch}` : branch);
      assert.equal(args.includes('--track'), remote);
    }),
  );
});

test('invariant: switched-name-strips-only-remote: switchedName: a remote branch loses only the name of its remote', () => {
  const part = fc.stringMatching(/^[\w.-]{1,6}$/);
  fc.assert(
    fc.property(part, fc.array(part, { minLength: 1, maxLength: 3 }), (remote, parts) => {
      const name = parts.join('/');
      assert.equal(switchedName(`${remote}/${name}`, true), name);
      assert.equal(switchedName(name, false), name);
    }),
  );
});

test('invariant: graph-scope-branch-never-option: graphScope: a chosen branch is never read as an option, and remotes are listed only when asked', () => {
  fc.assert(
    fc.property(fc.option(fc.string().filter(isRefName), { nil: undefined }), fc.boolean(), (branch, remotes) => {
      const scope = graphScope({ branch, remotes });
      if (branch !== undefined) return assert.deepEqual(scope, ['--end-of-options', branch]);
      assert.equal(scope.includes('--remotes'), remotes);
      assert.equal(scope.at(-1), 'HEAD');
    }),
  );
});

test('invariant: previews-to-prune-latest-within-cap: previewsToPrune: what stays is the latest previews, at most the cap', () => {
  const preview = fc.record({ path: fc.string(), mtime: fc.nat(1000) });
  fc.assert(
    fc.property(fc.array(preview, { maxLength: 40, size: 'max' }), (found) => {
      const removed = new Set(previewsToPrune(found));
      const kept = found.filter((f) => !removed.has(f));
      assert.equal(kept.length, Math.min(found.length, MAX_PREVIEWS));
      for (const k of kept) for (const r of removed) assert.ok(k.mtime >= r.mtime);
    }),
  );
});

test('invariant: preview-name-sharing-and-cleanup: previewName: one tab shares a name, per file does not, and both are cleaned up as previews', () => {
  fc.assert(
    fc.property(fc.string(), fc.string(), (a, b) => {
      assert.equal(previewName(a, 'single'), previewName(b, 'single'));
      assert.equal(previewName(a, 'per-file') === previewName(b, 'per-file'), a === b);
      for (const tabs of ['per-file', 'single'] as const)
        assert.equal(isStaleTmp(`${previewName(a, tabs)}.1.x.tmp`, Number.MAX_SAFE_INTEGER), true);
    }),
  );
});

test('invariant: diff-tabs-parse-per-file-unless-single: parseDiffTabs: anything but single keeps a tab per file', () => {
  assert.equal(parseDiffTabs('single'), 'single');
  assert.equal(parseDiffTabs('per-file'), 'per-file');
  assert.equal(parseDiffTabs(undefined), 'per-file');
  assert.equal(parseDiffTabs('tabs'), 'per-file');
});

test('invariant: stale-tmp-only-old-preview: isStaleTmp: only an old temporary file of a preview', () => {
  const hour = 3_600_000;
  assert.equal(isStaleTmp('a.gitdiff.1.x.tmp', hour + 1), true);
  assert.equal(isStaleTmp('pr-7.md.1.x.tmp', hour + 1), true);
  assert.equal(isStaleTmp('a.gitdiff.1.x.tmp', hour), false);
  assert.equal(isStaleTmp('a.gitdiff', hour * 2), false);
  assert.equal(isStaleTmp('a.tmp', hour * 2), false);
  fc.assert(
    fc.property(fc.string(), fc.nat(hour), (name, age) => {
      assert.equal(isStaleTmp(name, age), false);
    }),
  );
});

test('invariant: ref-name-never-option-or-early-end: isRefName: an accepted name can never be read as an option or end an argument early', () => {
  const candidate = fc.oneof(
    fc.string(),
    fc.string().map((s) => `-${s}`),
    fc.string().map((s) => `a\0${s}`),
  );
  fc.assert(
    fc.property(candidate, (name) => {
      if (isRefName(name)) assert.ok(name.length > 0 && name[0] !== '-' && !name.includes('\0'));
    }),
  );
  for (const name of ['HEAD', 'main', 'origin/x/HEAD', 'feat-1']) assert.equal(isRefName(name), true, name);
  for (const name of ['', '-', '--detach', 'a\0b', undefined, 1]) assert.equal(isRefName(name), false, String(name));
});
