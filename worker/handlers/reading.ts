import { clampLimit, graphScope, MAX_FILES } from '../../core/git/args';
import { parseBranches, parseCommitShow, parseFileLog, parseFiles, parseGraphLog } from '../../core/git/parse';
import { capChanges } from '../../core/repo/changes';
import { emptyDirs } from '../../core/repo/filetree';

import { assertHash, assertRel, commitDiffArgs, diffArgs } from '../args';
import { cappedDiff, git } from '../git';
import { assertInside } from '../paths';

import type { HandlerContext } from './context';

const MAX_TREE = 5000;
const GRAPH_MAX = 2000;
const LOG_LIMIT = 200;

export const registerReading = ({ orca, registry }: HandlerContext): void => {
  const { assertRepo } = registry;

  orca.panels.handle('repo.files', async ({ path }) => {
    await assertRepo(path);
    const files = parseFiles(
      await git(path, [
        '-c',
        'core.quotepath=false',
        'status',
        '--porcelain=v2',
        '--untracked-files=all',
        '--ignore-submodules=all',
      ]),
    );
    return capChanges(files, MAX_FILES);
  });

  orca.panels.handle('repo.tree', async ({ path }) => {
    await assertRepo(path);
    const list = async (args: string[]): Promise<string[]> =>
      (await git(path, ['-c', 'core.quotepath=false', 'ls-files', '-z', ...args])).split('\0').filter(Boolean);
    const paths = await list(['--cached', '--others', '--exclude-standard', '--deduplicate']);
    const untracked = await list(['--others', '--exclude-standard', '--directory']);
    const dirs = emptyDirs(untracked, paths);
    return { paths: paths.slice(0, MAX_TREE), dirs: dirs.slice(0, MAX_TREE), total: paths.length };
  });

  orca.panels.handle('file.diff', async ({ path, file, group }) => {
    await assertRepo(path);
    if (group === 'untracked') await assertInside(path, file);
    return cappedDiff(path, diffArgs(file, group));
  });

  orca.panels.handle('repo.branches', async ({ path }) => {
    await assertRepo(path);
    const fmt =
      '%(refname)%09%(refname:short)%09%(upstream:short)%09%(upstream:track)%09%(committerdate:unix)%09%(HEAD)%09%(symref)';
    const out = await git(path, [
      'for-each-ref',
      `--format=${fmt}`,
      '--sort=-committerdate',
      'refs/heads',
      'refs/remotes',
    ]);
    return { branches: parseBranches(out) };
  });

  orca.panels.handle('file.log', async ({ path, file }) => {
    await assertRepo(path);
    assertRel(file);
    const out = await git(
      path,
      [
        '-c',
        'core.quotepath=false',
        'log',
        '--follow',
        '--name-only',
        `-n${LOG_LIMIT + 1}`,
        '--format=%x01%h%x09%an%x09%ct%x09%s',
        '--',
        file,
      ],
      { timeout: 60_000 },
    );
    const all = parseFileLog(out);
    return { commits: all.slice(0, LOG_LIMIT), truncated: all.length > LOG_LIMIT };
  });

  orca.panels.handle('repo.graph', async ({ path, limit: rawLimit, remotes, branch }) => {
    await assertRepo(path);
    const limit = clampLimit(rawLimit, GRAPH_MAX);
    const names = (await git(path, ['remote']).catch(() => '')).split('\n').filter(Boolean);
    const scope = graphScope({ branch, remotes });
    const head = await git(path, ['rev-parse', 'HEAD']).catch(() => '');
    // Repo with no history: `log HEAD` would give a raw error.
    if (!head.trim()) return { commits: [], hasMore: false };
    const out = await git(
      path,
      ['log', '--topo-order', `-n${limit + 1}`, '--format=%x01%H%x09%P%x09%an%x09%ct%x09%D%x09%s', ...scope, '--'],
      { timeout: 60_000 },
    );
    const all = parseGraphLog(out, names);
    return {
      commits: all.slice(0, limit),
      head: head.trim(),
      hasMore: all.length > limit && limit < GRAPH_MAX,
    };
  });

  orca.panels.handle('commit.detail', async ({ path, hash }) => {
    await assertRepo(path);
    assertHash(hash);
    // -m --first-parent: for a merge shows the differences against the first parent.
    const show = [
      '-c',
      'core.quotepath=false',
      'show',
      '--no-ext-diff',
      '--no-textconv',
      '--ignore-submodules=all',
      '-m',
      '--first-parent',
      '-M',
    ];
    const out = await git(path, [...show, '--name-status', '--format=%x01%B%x01', hash, '--']);
    return parseCommitShow(out);
  });

  orca.panels.handle('commit.diff', async ({ path, hash, file, origFile }) => {
    await assertRepo(path);
    return cappedDiff(path, commitDiffArgs(hash, file, origFile));
  });
};
