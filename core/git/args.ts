import type { FileGroup } from '../../protocol/protocol';

import { err, ok, type Result } from '../result';

import { REMOTE_REFS } from './parse';

export type ArgsError = 'invalid-path' | 'invalid-operation';

export const MAX_FILES = 2000;

const HASH_RE = /^[0-9a-f]{4,64}$/i;

export const isHash = (hash: unknown): hash is string => typeof hash === 'string' && HASH_RE.test(hash);

/** Path relative to the repo: no absolute paths, NUL or `..` segments. `isAbsolute` is the platform's. */
export const isRelPath = (file: unknown, isAbsolute: (p: string) => boolean): file is string =>
  typeof file === 'string' &&
  file !== '' &&
  !file.includes('\0') &&
  !isAbsolute(file) &&
  !file.split(/[\\/]/).includes('..');

const relPaths = (files: unknown, isAbsolute: (p: string) => boolean): Result<readonly string[], ArgsError> =>
  Array.isArray(files) && files.length > 0 && files.length <= MAX_FILES && files.every((f) => isRelPath(f, isAbsolute))
    ? ok(files.filter((f): f is string => typeof f === 'string'))
    : err('invalid-path');

export const stageArgs = (
  op: unknown,
  files: unknown,
  isAbsolute: (p: string) => boolean,
): Result<readonly string[], ArgsError> => {
  const list = relPaths(files, isAbsolute);
  if (!list.ok) return list;
  const cmd = op === 'stage' ? ['add'] : op === 'unstage' ? ['reset', '-q'] : undefined;
  return cmd ? ok(['--literal-pathspecs', ...cmd, '--', ...list.value]) : err('invalid-operation');
};

export const discardArgs = (
  group: unknown,
  files: unknown,
  isAbsolute: (p: string) => boolean,
): Result<readonly string[], ArgsError> => {
  const cmd =
    group === 'unstaged' ? ['restore', '--worktree'] : group === 'untracked' ? ['clean', '-f', '-q'] : undefined;
  if (!cmd) return err('invalid-operation');
  const list = relPaths(files, isAbsolute);
  return list.ok ? ok(['--literal-pathspecs', ...cmd, '--', ...list.value]) : list;
};

const toNumber = (value: unknown): number =>
  typeof value === 'number' || (typeof value === 'string' && value !== '') ? Number(value) : NaN;

export const clampLimit = (limit: unknown, max = 5000): number => {
  const n = toNumber(limit);
  return Number.isInteger(n) ? Math.min(Math.max(n, 1), max) : Math.min(300, max);
};

export const clampDepth = (value: unknown): number => {
  const n = toNumber(value);
  return Number.isInteger(n) ? Math.min(Math.max(n, 0), 6) : 3;
};

/** git arguments for the full-context diff of a file, by group. `file` is already checked. */
export const diffArgs = (file: string, group: FileGroup): readonly string[] => {
  switch (group) {
    case 'staged':
      return ['diff', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all', '--cached', '-U1000000', '--', file];
    case 'untracked':
    case 'conflict':
      return ['diff', '--no-ext-diff', '--no-textconv', '--no-index', '-U1000000', '--', '/dev/null', file];
    case 'unstaged':
      return ['diff', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all', '-U1000000', '--', file];
  }
};

/** git arguments for the diff of a file inside a commit (merge: against the first parent). Values are already checked. */
export const commitDiffArgs = (hash: string, file: string, origFile?: string): readonly string[] => {
  const paths = origFile !== undefined && origFile !== '' && origFile !== file ? [origFile, file] : [file];
  return [
    'show',
    '--no-ext-diff',
    '--no-textconv',
    '--ignore-submodules=all',
    '-m',
    '--first-parent',
    '--format=',
    '-M',
    '-U1000000',
    hash,
    '--',
    ...paths,
  ];
};

/** The full ref for a remote branch: a local branch with the same name would make the short one ambiguous. */
export const switchArgs = (branch: string, remote: boolean): readonly string[] =>
  remote ? ['switch', '--track', '--', REMOTE_REFS + branch] : ['switch', '--', branch];

/** Name of the branch HEAD ends up on: `--track` drops the remote's name. */
export const switchedName = (branch: string, remote: boolean): string =>
  remote ? branch.replace(/^[^/]+\//, '') : branch;

type GraphScope = { readonly branch: string | undefined; readonly remotes: boolean };

/** Revisions of the graph's `git log`. */
export const graphScope = ({ branch, remotes }: GraphScope): readonly string[] =>
  // `HEAD` after the refs to include a detached HEAD too; without a filter: all branches and tags.
  // `--end-of-options`: a branch name starting with `-` never becomes an option.
  branch !== undefined && branch !== ''
    ? ['--end-of-options', branch]
    : ['--branches', '--tags', ...(remotes ? ['--remotes'] : []), 'HEAD'];
