import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, test } from 'vitest';

import { folder, mount, repo, git, write } from './worker-harness';

const PATH = process.env.PATH;
afterEach(() => {
  process.env.PATH = PATH;
});

const PR = {
  id: 'PR_7',
  number: 7,
  title: 'T',
  state: 'OPEN',
  isDraft: true,
  url: 'https://github.com/o/r/pull/7',
  baseRefName: 'main',
  headRefName: 'feat',
  baseRefOid: 'b'.repeat(40),
  headRefOid: 'a'.repeat(40),
  commits: [],
  changedFiles: 1,
  statusCheckRollup: [],
  body: 'Why',
};

/** Commits that no test repo has, so the diff comes from `gh`. */
const ABSENT = { base: 'b'.repeat(40), head: 'a'.repeat(40) };

type FakeGh = { readonly marker: string };

const page = (...paths: readonly string[]) => ({
  data: {
    repository: {
      pullRequest: {
        files: {
          nodes: paths.map((path) => ({
            path,
            changeType: path === 'b.txt' ? 'ADDED' : 'MODIFIED',
            additions: 1,
            deletions: 0,
            viewerViewedState: 'UNVIEWED',
          })),
        },
      },
    },
  },
});

/** A `gh` first in PATH that records its working folder and arguments, then answers like the real one. */
const fakeGh = (answer: { readonly stdout?: string; readonly stderr?: string; readonly code: number }): FakeGh => {
  const dir = folder();
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  const marker = join(dir, 'called');
  const script = [
    '#!/bin/sh',
    `echo "$PWD $*" >> '${marker}'`,
    // The file list is a second call, `gh api`.
    `if [ "$1" = api ] && [ "$5" = --paginate ]; then printf '%s' '${JSON.stringify([page('a.txt')])}'; exit 0; fi`,
    `printf '%s' '${answer.stdout ?? ''}'`,
    `printf '%s' '${answer.stderr ?? ''}' >&2`,
    `exit ${answer.code}`,
  ].join('\n');
  writeFileSync(join(bin, 'gh'), script);
  chmodSync(join(bin, 'gh'), 0o755);
  process.env.PATH = `${bin}:${PATH ?? ''}`;
  return { marker };
};

test('repo.pr: reads the pull request of the branch with gh in the repo folder', async () => {
  const gh = fakeGh({ stdout: JSON.stringify(PR), code: 0 });
  const dir = repo(join(folder(), 'r'));
  const w = await mount(dir);
  const outcome = await w.request('repo.pr', { path: dir });
  assert.ok(outcome.ok && outcome.pr.number === 7 && outcome.pr.isDraft && outcome.pr.state === 'open');
  const [cwd, ...args] = readFileSync(gh.marker, 'utf8').trim().split(' ');
  assert.equal(cwd, dir);
  assert.deepEqual(args.slice(0, 3), ['pr', 'view', '--json']);
});

test('repo.pr: reports a branch without a pull request', async () => {
  fakeGh({ stderr: 'no pull requests found for branch "main"', code: 1 });
  const dir = repo(join(folder(), 'r'));
  const w = await mount(dir);
  const outcome = await w.request('repo.pr', { path: dir });
  assert.ok(!outcome.ok && outcome.reason === 'no-pull-request');
});

test('repo.pr: does not run gh in an untrusted repo', async () => {
  const gh = fakeGh({ stdout: JSON.stringify(PR), code: 0 });
  const dir = repo(join(folder(), 'r'));
  const w = await mount(dir, { trustedDirs: '', autoTrustWorkspace: 'off' });
  await assert.rejects(w.request('repo.pr', { path: dir }), /./);
  assert.equal(existsSync(gh.marker), false);
});

test('repo.pr: disabled PR support never starts gh', async () => {
  const gh = fakeGh({ stdout: JSON.stringify(PR), code: 0 });
  const dir = repo(join(folder(), 'r'));
  const w = await mount(dir, { pullRequests: 'off' });
  const outcome = await w.request('repo.pr', { path: dir });
  assert.ok(!outcome.ok && outcome.reason === 'disabled');
  assert.equal(existsSync(gh.marker), false);
});

test('repo.pr: counts local commits absent from the PR head without fetching', async () => {
  const dir = repo(join(folder(), 'r'));
  const headRefOid = git(dir, 'rev-parse', 'HEAD');
  fakeGh({ stdout: JSON.stringify({ ...PR, headRefOid }), code: 0 });
  write(dir, 'a.txt', 'changed');
  git(dir, 'commit', '-am', 'local');
  const w = await mount(dir);
  const outcome = await w.request('repo.pr', { path: dir });
  assert.ok(outcome.ok && outcome.unpushed === 1);
});

test('pr.diff.open: asks gh when the commits of the pull request are not in the repo', async () => {
  const diff = 'diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1 +1 @@\n-old\n+remote\n';
  const gh = fakeGh({ stdout: diff, code: 0 });
  const dir = repo(join(folder(), 'r'));
  const w = await mount(dir);
  assert.deepEqual(await w.request('pr.diff.open', { path: dir, number: 7, ...ABSENT, file: 'a.txt' }), {
    opened: true,
  });
  const args = readFileSync(gh.marker, 'utf8');
  assert.ok(args.includes('pr diff 7 --color never'));
  const payload = JSON.parse(readFileSync(join(dir, '.repo-deck', 'a.txt.gitdiff'), 'utf8'));
  assert.equal(payload.diff, diff);
  assert.equal(payload.title, 'PR #7');
});

/** A base branch that moved on after the pull request branched off, and a head that is behind the checkout. */
const branchedRepo = () => {
  const dir = repo(join(folder(), 'r'));
  const lines = Array.from({ length: 20 }, (_, i) => `line ${i}`);
  write(dir, 'old name.txt', lines.join('\n'));
  git(dir, 'add', '-A');
  git(dir, 'commit', '-m', 'start');
  git(dir, 'switch', '-c', 'feat');
  git(dir, 'mv', 'old name.txt', 'new name.txt');
  write(dir, 'new name.txt', lines.map((l, i) => (i === 10 ? 'from the pull request' : l)).join('\n'));
  git(dir, 'commit', '-am', 'head');
  const head = git(dir, 'rev-parse', 'HEAD');
  git(dir, 'switch', 'main');
  write(dir, 'base-only.txt', 'base');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-m', 'base moved on');
  const base = git(dir, 'rev-parse', 'HEAD');
  git(dir, 'switch', 'feat');
  write(dir, 'new name.txt', lines.map((l, i) => (i === 10 ? 'not pushed' : l)).join('\n'));
  git(dir, 'commit', '-am', 'unpushed');
  write(dir, 'new name.txt', 'uncommitted');
  return { dir, base, head };
};

const payloadOf = (dir: string, name: string) =>
  JSON.parse(readFileSync(join(dir, '.repo-deck', `${name}.gitdiff`), 'utf8'));

test('pr.diff.open: reads the diff from the local commits of the pull request without gh', async () => {
  const gh = fakeGh({ stdout: '', code: 0 });
  const { dir, base, head } = branchedRepo();
  // The user's settings must not change what is shown.
  git(dir, 'config', 'diff.noprefix', 'true');
  git(dir, 'config', 'diff.renames', 'false');
  git(dir, 'config', 'diff.context', '0');
  const w = await mount(dir);
  const outcome = await w.request('pr.diff.open', { path: dir, number: 7, base, head, file: 'new name.txt' });
  assert.deepEqual(outcome, { opened: true });
  const { diff, title } = payloadOf(dir, 'new name.txt');
  assert.equal(title, 'PR #7');
  assert.match(diff, /rename from old name\.txt\nrename to new name\.txt\n/);
  assert.match(diff, /^--- a\/old name\.txt/m);
  assert.match(diff, /^ line 7\n line 8\n line 9\n-line 10\n\+from the pull request\n line 11/m);
  assert.doesNotMatch(diff, /not pushed|uncommitted|base-only/);
  assert.equal(existsSync(gh.marker), false);
});

test('pr.diff.open: asks gh when the local commits do not change the file', async () => {
  const diff =
    'diff --git a/base-only.txt b/base-only.txt\n--- a/base-only.txt\n+++ b/base-only.txt\n@@ -1 +1 @@\n-a\n+b\n';
  fakeGh({ stdout: diff, code: 0 });
  const { dir, base, head } = branchedRepo();
  const w = await mount(dir);
  await w.request('pr.diff.open', { path: dir, number: 7, base, head, file: 'base-only.txt' });
  assert.equal(payloadOf(dir, 'base-only.txt').diff, diff);
});

test('pr.diff.open: rejects untrusted repos, unsafe paths, invalid numbers and disabled support before gh', async () => {
  const gh = fakeGh({ stdout: '', code: 0 });
  const dir = repo(join(folder(), 'r'));
  const trusted = await mount(dir);
  const input = { path: dir, number: 7, ...ABSENT, file: 'a.txt' };
  for (const over of [
    { number: -1 },
    { number: 1.5 },
    { file: '../escape' },
    { base: '--output=x' },
    { head: 'HEAD' },
  ]) {
    await assert.rejects(trusted.request('pr.diff.open', { ...input, ...over }));
  }
  const disabled = await mount(dir, { pullRequests: 'off' });
  await assert.rejects(disabled.request('pr.diff.open', input));
  const untrusted = await mount(dir, { trustedDirs: '', autoTrustWorkspace: 'off' });
  await assert.rejects(untrusted.request('pr.diff.open', input));
  assert.equal(existsSync(gh.marker), false);
});

test('repo.pr: reads every page of the files with their viewed state from GraphQL', async () => {
  const dir = repo(join(folder(), 'r'));
  const gh = fakeGh({ stdout: JSON.stringify(PR), code: 0 });
  const binary = join(process.env.PATH!.split(':')[0]!, 'gh');
  const initial = JSON.stringify({ ...PR, changedFiles: 2 });
  const files = JSON.stringify([page('a.txt'), page('b.txt')]);
  writeFileSync(
    binary,
    `#!/bin/sh\necho "$*" >> '${gh.marker}'\ncase "$1" in\npr) printf '%s' '${initial}';;\napi) printf '%s' '${files}';;\nesac\n`,
  );
  const w = await mount(dir);
  const result = await w.request('repo.pr', { path: dir });
  assert.ok(result.ok);
  assert.deepEqual(
    result.pr.files.map((f) => `${f.statusLetter} ${f.path} ${f.viewed}`),
    ['M a.txt unviewed', 'A b.txt unviewed'],
  );
  const calls = readFileSync(gh.marker, 'utf8');
  assert.match(calls, /api graphql --hostname github.com --paginate --slurp/);
  assert.match(calls, /viewerViewedState[\s\S]*-f owner=o -f repo=r -F number=7/);
});

const viewedInput = (path: string, viewed: boolean) => ({ path, url: PR.url, id: PR.id, file: '@a.txt', viewed });

test('repo.pr: marks a file as viewed on GitHub', async () => {
  const dir = repo(join(folder(), 'r'));
  const w = await mount(dir);
  for (const [viewed, mutation] of [
    [true, /\{markFileAsViewed\(/],
    [false, /\{unmarkFileAsViewed\(/],
  ] as const) {
    const gh = fakeGh({ stdout: '', code: 0 });
    assert.deepEqual(await w.request('pr.file.viewed', viewedInput(dir, viewed)), { ok: true });
    const call = readFileSync(gh.marker, 'utf8');
    assert.match(call, mutation);
    assert.match(call, /api graphql --hostname github.com -f query=/);
    // `-f`, so that gh does not read a file named by the path.
    assert.match(call, /-f id=PR_7 -f file=@a.txt/);
  }
});

test('repo.pr: reports why GitHub refused a viewed mark', async () => {
  const dir = repo(join(folder(), 'r'));
  fakeGh({ stderr: 'Resource not accessible', code: 1 });
  const w = await mount(dir);
  assert.deepEqual(await w.request('pr.file.viewed', viewedInput(dir, true)), {
    ok: false,
    error: 'Resource not accessible',
  });
});

test('repo.pr: never writes to GitHub from an untrusted or disabled repo', async () => {
  const gh = fakeGh({ stdout: '', code: 0 });
  const dir = repo(join(folder(), 'r'));
  const trusted = await mount(dir);
  for (const over of [{ id: '@secret' }, { file: '../escape' }, { url: 'file:///etc/passwd' }]) {
    await assert.rejects(trusted.request('pr.file.viewed', { ...viewedInput(dir, true), ...over }));
  }
  const disabled = await mount(dir, { pullRequests: 'off' });
  await assert.rejects(disabled.request('pr.file.viewed', viewedInput(dir, true)));
  const untrusted = await mount(dir, { trustedDirs: '', autoTrustWorkspace: 'off' });
  await assert.rejects(untrusted.request('pr.file.viewed', viewedInput(dir, true)));
  assert.equal(existsSync(gh.marker), false);
});

test('pr.description.open: writes the description as Markdown and opens it in the editor', async () => {
  const gh = fakeGh({ stdout: JSON.stringify({ title: 'T', body: '## Summary\r\n\r\nWhy' }), code: 0 });
  const dir = repo(join(folder(), 'r'));
  const w = await mount(dir);
  assert.deepEqual(await w.request('pr.description.open', { path: dir, number: 7 }), { opened: true });
  assert.ok(readFileSync(gh.marker, 'utf8').includes('pr view 7 --json title,body'));
  assert.equal(readFileSync(join(dir, '.repo-deck', 'pr-7.md'), 'utf8'), '# T (#7)\n\n## Summary\n\nWhy\n');
  assert.equal(git(dir, 'status', '--porcelain'), '');
});

test('pr.description.open: never runs gh for untrusted repos, invalid numbers or disabled support', async () => {
  const gh = fakeGh({ stdout: '', code: 0 });
  const dir = repo(join(folder(), 'r'));
  const trusted = await mount(dir);
  await assert.rejects(trusted.request('pr.description.open', { path: dir, number: -1 }));
  const disabled = await mount(dir, { pullRequests: 'off' });
  await assert.rejects(disabled.request('pr.description.open', { path: dir, number: 7 }));
  const untrusted = await mount(dir, { trustedDirs: '', autoTrustWorkspace: 'off' });
  await assert.rejects(untrusted.request('pr.description.open', { path: dir, number: 7 }));
  assert.equal(existsSync(gh.marker), false);
});
