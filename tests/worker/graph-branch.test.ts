import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'vitest';

import { graphFilter } from '../../src/core/panel/graph-tab';

import { folder, git, mount, repo } from './worker-harness';

test('repo.graph: a remote branch is shown by its full ref, even with a local branch of the same name', async () => {
  const dir = repo(join(folder(), 'app'));
  git(dir, 'switch', '-q', '-c', 'far');
  git(dir, 'commit', '-q', '--allow-empty', '-m', 'on the remote');
  git(dir, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  git(dir, 'switch', '-q', 'main');
  git(dir, 'branch', '-q', 'origin/main');
  const w = await mount(dir);
  await w.request('repos.list');

  const subjects = async (remote: boolean): Promise<string[]> => {
    const branch = graphFilter({ name: 'origin/main', remote });
    const page = await w.request('repo.graph', { path: dir, limit: 50, remotes: false, branch });
    return page.commits.map((c) => c.subject);
  };

  assert.deepEqual(await subjects(true), ['on the remote', 'init']);
  assert.deepEqual(await subjects(false), ['init']);
});
