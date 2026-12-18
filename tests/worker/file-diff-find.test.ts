import assert from 'node:assert/strict';
import { mkdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';

import { textDigest } from '../../src/core/diff/match';

import { folder, git, mount, repo, write } from './worker-harness';

type Candidate = { repoName: string; file: string; changeGroup: string };

const find = async (ws: string, text: string): Promise<readonly Candidate[]> => {
  const w = await mount(ws);
  const answer = await w.request('file.diff.find', textDigest(text));
  return answer.candidates.map(({ repoName, file, changeGroup }) => ({ repoName, file, changeGroup }));
};

test('file.diff.find: the one changed file with the text, with the change the diff shows', async () => {
  const ws = folder();
  const one = repo(join(ws, 'one'));
  write(one, 'a.txt', 'staged\n');
  git(one, 'add', 'a.txt');
  write(one, 'a.txt', 'edited\n');
  write(one, 'new.txt', 'fresh\n');

  assert.deepEqual(await find(ws, 'edited\n'), [{ repoName: 'one', file: 'a.txt', changeGroup: 'unstaged' }]);
  assert.deepEqual(await find(ws, 'fresh\n'), [{ repoName: 'one', file: 'new.txt', changeGroup: 'untracked' }]);
});

test('file.diff.find: nothing for an unchanged file, unsaved text or a symlink', async () => {
  const ws = folder();
  const one = repo(join(ws, 'one'));
  symlinkSync('a.txt', join(one, 'link.txt'));

  assert.deepEqual(await find(ws, 'a\n'), []);
  write(one, 'a.txt', 'saved\n');
  assert.deepEqual(await find(ws, 'not saved yet\n'), []);
});

test('file.diff.find: every changed file with the same text, across repos', async () => {
  const ws = folder();
  for (const name of ['one', 'two']) {
    const dir = repo(join(ws, name));
    mkdirSync(join(dir, 'sub'));
    write(dir, 'sub/same.txt', 'same\n');
  }

  assert.deepEqual((await find(ws, 'same\n')).map((c) => `${c.repoName}/${c.file}`).sort(), [
    'one/sub/same.txt',
    'two/sub/same.txt',
  ]);
});
