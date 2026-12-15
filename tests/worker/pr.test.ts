import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, test } from 'vitest';

import { folder, mount, repo } from './worker-harness';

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
  statusCheckRollup: [],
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
