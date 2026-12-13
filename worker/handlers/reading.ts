import { clampLimit, graphScope, MAX_FILES } from '../../core/git/args';
import { parseGrep, searchTerms } from '../../core/git/grep';
import { parseBranches, parseCommitShow, parseFileLog, parseFiles, parseGraphLog } from '../../core/git/parse';
import type { GitArg } from '../../core/git/types';
import { capChanges } from '../../core/repo/changes';
import { emptyDirs } from '../../core/repo/filetree';

import { assertHash, assertRefName, assertRel, commitDiffArgs, diffArgs, grepArgs } from '../args';
import { cappedDiff, git, gitGrep } from '../git';
import { assertInside } from '../paths';

import type { HandlerContext } from './context';

const MAX_TREE = 5000;
const GRAPH_MAX = 2000;
const LOG_LIMIT = 200;

export const registerReading = ({ orca, registry }: HandlerContext): void => {
  const { assertRepo } = registry;

  orca.panels.handle('repo.files', async ({ path }) => {
    const repo = await assertRepo(path);
    const files = parseFiles(
      await git(repo, [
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
    const repo = await assertRepo(path);
    const list = async (args: readonly GitArg[]): Promise<string[]> =>
      (await git(repo, ['-c', 'core.quotepath=false', 'ls-files', '-z', ...args])).split('\0').filter(Boolean);
    const paths = await list(['--cached', '--others', '--exclude-standard', '--deduplicate']);
    const untracked = await list(['--others', '--exclude-standard', '--directory']);
    const dirs = emptyDirs(untracked, paths);
    return { paths: paths.slice(0, MAX_TREE), dirs: dirs.slice(0, MAX_TREE), total: paths.length };
  });

  orca.panels.handle('repo.grep', async ({ path, query, paths }) => {
    const repo = await assertRepo(path);
    const { out, cut } = await gitGrep(repo, grepArgs(query, paths));
    return parseGrep(out, searchTerms(query), cut);
  });

  orca.panels.handle('file.diff', async ({ path, file, group }) => {
    const repo = await assertRepo(path);
    if (group === 'untracked') await assertInside(repo, file);
    return cappedDiff(repo, diffArgs(file, group));
  });

  orca.panels.handle('repo.branches', async ({ path }) => {
    const repo = await assertRepo(path);
    const fmt =
      '%(refname)%09%(refname:short)%09%(upstream:short)%09%(upstream:track)%09%(committerdate:unix)%09%(HEAD)%09%(symref)';
    const out = await git(repo, [
      'for-each-ref',
      `--format=${fmt}`,
      '--sort=-committerdate',
      'refs/heads',
      'refs/remotes',
    ]);
    return { branches: parseBranches(out) };
  });

  orca.panels.handle('file.log', async ({ path, file }) => {
    const repo = await assertRepo(path);
    const rel = assertRel(file);
    const out = await git(
      repo,
      [
        '-c',
        'core.quotepath=false',
        'log',
        '--follow',
        '--name-only',
        `-n${LOG_LIMIT + 1}`,
        '--format=%x01%h%x09%an%x09%ct%x09%s',
        '--',
        rel,
      ],
      { timeout: 60_000 },
    );
    const all = parseFileLog(out);
    return { commits: all.slice(0, LOG_LIMIT), truncated: all.length > LOG_LIMIT };
  });

  orca.panels.handle('repo.graph', async ({ path, limit: rawLimit, remotes, branch }) => {
    const repo = await assertRepo(path);
    const limit = clampLimit(rawLimit, GRAPH_MAX);
    const names = (await git(repo, ['remote']).catch(() => '')).split('\n').filter(Boolean);
    const chosen = branch === undefined || branch === '' ? undefined : assertRefName(branch);
    const scope = graphScope({ branch: chosen, remotes });
    const head = await git(repo, ['rev-parse', 'HEAD']).catch(() => '');
    // Repo with no history: `log HEAD` would give a raw error.
    if (!head.trim()) return { commits: [], hasMore: false };
    const out = await git(
      repo,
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
    const repo = await assertRepo(path);
    const commit = assertHash(hash);
    // -m --first-parent: for a merge shows the differences against the first parent.
    const show: readonly GitArg[] = [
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
    const out = await git(repo, [...show, '--name-status', '--format=%x01%B%x01', commit, '--']);
    return parseCommitShow(out);
  });

  orca.panels.handle('commit.diff', async ({ path, hash, file, origFile }) => {
    const repo = await assertRepo(path);
    return cappedDiff(repo, commitDiffArgs(hash, file, origFile));
  });
};
