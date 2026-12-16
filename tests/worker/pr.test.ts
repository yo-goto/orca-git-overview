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
  number: 7,
  title: 'T',
  state: 'OPEN',
  isDraft: true,
  url: 'https://github.com/o/r/pull/7',
  baseRefName: 'main',
  headRefName: 'feat',
  headRefOid: 'a'.repeat(40),
  files: [{ path: 'a.txt', changeType: 'MODIFIED', additions: 1, deletions: 0 }],
  commits: [],
  changedFiles: 1,
  statusCheckRollup: [],
  body: 'Why',
};

type FakeGh = { readonly marker: string };

/** A `gh` first in PATH that records its working folder and arguments, then answers like the real one. */
const fakeGh = (answer: { readonly stdout?: string; readonly stderr?: string; readonly code: number }): FakeGh => {
  const dir = folder();
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  const marker = join(dir, 'called');
  const script = [
    '#!/bin/sh',
    `echo "$PWD $*" > '${marker}'`,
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

test('pr.diff.open: opens only the selected PR file through the diff editor', async () => {
  const diff = 'diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1 +1 @@\n-old\n+remote\n';
  const gh = fakeGh({ stdout: diff, code: 0 });
  const dir = repo(join(folder(), 'r'));
  const w = await mount(dir);
  assert.deepEqual(await w.request('pr.diff.open', { path: dir, number: 7, file: 'a.txt' }), { opened: true });
  const args = readFileSync(gh.marker, 'utf8');
  assert.ok(args.includes('pr diff 7 --color never'));
  const payload = JSON.parse(readFileSync(join(dir, '.repo-deck', 'a.txt.gitdiff'), 'utf8'));
  assert.equal(payload.diff, diff);
  assert.equal(payload.title, 'PR #7');
});

test('pr.diff.open: rejects untrusted repos, unsafe paths, invalid numbers and disabled support before gh', async () => {
  const gh = fakeGh({ stdout: '', code: 0 });
  const dir = repo(join(folder(), 'r'));
  const trusted = await mount(dir);
  for (const over of [{ number: -1 }, { number: 1.5 }, { file: '../escape' }]) {
    await assert.rejects(trusted.request('pr.diff.open', { path: dir, number: 7, file: 'a.txt', ...over }));
  }
  const disabled = await mount(dir, { pullRequests: 'off' });
  await assert.rejects(disabled.request('pr.diff.open', { path: dir, number: 7, file: 'a.txt' }));
  const untrusted = await mount(dir, { trustedDirs: '', autoTrustWorkspace: 'off' });
  await assert.rejects(untrusted.request('pr.diff.open', { path: dir, number: 7, file: 'a.txt' }));
  assert.equal(existsSync(gh.marker), false);
});

test('repo.pr: follows API pages when gh pr view omits files after the first hundred', async () => {
  const dir = repo(join(folder(), 'r'));
  const gh = fakeGh({ stdout: JSON.stringify(PR), code: 0 });
  const binary = join(process.env.PATH!.split(':')[0]!, 'gh');
  const initial = JSON.stringify({ ...PR, changedFiles: 2 });
  writeFileSync(
    binary,
    `#!/bin/sh\necho "$*" >> '${gh.marker}'\ncase "$1" in\npr) printf '%s' '${initial}';;\napi) printf '%s' '[[{"filename":"a.txt","status":"modified","additions":1,"deletions":0}],[{"filename":"b.txt","status":"added","additions":2,"deletions":0}]]';;\nesac\n`,
  );
  const w = await mount(dir);
  const result = await w.request('repo.pr', { path: dir });
  assert.ok(result.ok);
  assert.deepEqual(
    result.pr.files.map((f) => `${f.statusLetter} ${f.path}`),
    ['M a.txt', 'A b.txt'],
  );
  assert.match(
    readFileSync(gh.marker, 'utf8'),
    /api --paginate --slurp --hostname github.com repos\/o\/r\/pulls\/7\/files\?per_page=100/,
  );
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
