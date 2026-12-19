import assert from 'node:assert/strict';
import { mkdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';

import { folder, mount, repo, worker, write } from './worker-harness';

const revealed: string[] = [];
worker.system.reveal = async (path: string): Promise<void> => {
  revealed.push(path);
};

const setup = async () => {
  const root = folder();
  const ws = repo(join(root, 'ws'));
  mkdirSync(join(ws, 'docs'));
  write(ws, 'docs/n.md', 'n\n');
  write(root, 'secret.txt', 's\n');
  revealed.length = 0;
  return { root, ws, w: await mount(ws) };
};

test('file.revealInFinder selects the file in its parent folder', async () => {
  const { ws, w } = await setup();
  for (const file of ['docs/n.md', 'docs', ''])
    assert.deepEqual(await w.request('file.revealInFinder', { path: ws, file }), { ok: true });
  assert.deepEqual(revealed, [join(ws, 'docs/n.md'), join(ws, 'docs'), ws]);
});

test('file.revealInFinder rejects a path outside the repository', async () => {
  const { root, ws, w } = await setup();
  symlinkSync(root, join(ws, 'out'));
  for (const file of ['../secret.txt', join(root, 'secret.txt'), 'out/secret.txt'])
    await assert.rejects(w.request('file.revealInFinder', { path: ws, file }));
  await assert.rejects(w.request('file.revealInFinder', { path: root, file: 'secret.txt' }));
  assert.deepEqual(revealed, []);
});

test('file.revealInFinder reports a path that is gone, and a failure of Finder', async () => {
  const { ws, w } = await setup();
  const gone = await w.request('file.revealInFinder', { path: ws, file: 'nope.txt' });
  assert.deepEqual(gone, { ok: false, error: 'nope.txt no longer exists' });
  assert.deepEqual(revealed, []);
  worker.system.reveal = async () => {
    throw new Error('boom');
  };
  assert.deepEqual(await w.request('file.revealInFinder', { path: ws, file: 'a.txt' }), { ok: false, error: 'boom' });
});
