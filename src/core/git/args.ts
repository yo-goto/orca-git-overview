import type { ChangeGroup } from '../../protocol/protocol';

import { err, ok, type Result } from '../result';

import { REMOTE_REFS } from './parse';
import type { GitArg, Hash, RefName, RelPath } from './types';

export type ArgsError = 'invalid-path' | 'invalid-operation';

export const MAX_FILES = 2000;

const HASH_RE = /^[0-9a-f]{4,64}$/i;

export const isHash = (hash: unknown): hash is Hash => typeof hash === 'string' && HASH_RE.test(hash);

/** Path relative to the repo: no absolute paths, NUL or `..` segments. `isAbsolute` is the platform's. */
export const isRelPath = (file: unknown, isAbsolute: (p: string) => boolean): file is RelPath =>
  typeof file === 'string' &&
  file !== '' &&
  !file.includes('\0') &&
  !isAbsolute(file) &&
  !file.split(/[\\/]/).includes('..');

/** A branch or revision name that git cannot read as an option. git itself rejects the other bad names. */
export const isRefName = (name: unknown): name is RefName =>
  typeof name === 'string' && name !== '' && !name.startsWith('-') && !name.includes('\0');

const relPaths = (files: unknown, isAbsolute: (p: string) => boolean): Result<readonly RelPath[], ArgsError> =>
  Array.isArray(files) && files.length > 0 && files.length <= MAX_FILES && files.every((f) => isRelPath(f, isAbsolute))
    ? ok(files.filter((f): f is RelPath => isRelPath(f, isAbsolute)))
    : err('invalid-path');

export const stageArgs = (
  op: unknown,
  files: unknown,
  isAbsolute: (p: string) => boolean,
): Result<readonly GitArg[], ArgsError> => {
  const list = relPaths(files, isAbsolute);
  if (!list.ok) return list;
  const cmd: readonly GitArg[] | undefined = op === 'stage' ? ['add'] : op === 'unstage' ? ['reset', '-q'] : undefined;
  return cmd ? ok(['--literal-pathspecs', ...cmd, '--', ...list.value]) : err('invalid-operation');
};

export const discardArgs = (
  changeGroup: unknown,
  files: unknown,
  isAbsolute: (p: string) => boolean,
): Result<readonly GitArg[], ArgsError> => {
  const cmd: readonly GitArg[] | undefined =
    changeGroup === 'unstaged'
      ? ['restore', '--worktree']
      : changeGroup === 'untracked'
        ? ['clean', '-f', '-q']
        : undefined;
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

/** git arguments for the full-context diff of a file, by change group. */
export const diffArgs = (file: RelPath, changeGroup: ChangeGroup): readonly GitArg[] => {
  switch (changeGroup) {
    case 'staged':
      return ['diff', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all', '--cached', '-U1000000', '--', file];
    case 'untracked':
    case 'conflict':
      return ['diff', '--no-ext-diff', '--no-textconv', '--no-index', '-U1000000', '--', '/dev/null', file];
    case 'unstaged':
      return ['diff', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all', '-U1000000', '--', file];
  }
};

type PrRange = { readonly base: Hash; readonly head: Hash };

// What a pull request shows: the changes of `head` since it left `base`.
const prDiffBase = [
  '--literal-pathspecs',
  'diff',
  '--no-ext-diff',
  '--no-textconv',
  '--ignore-submodules=all',
  '--find-renames',
  '--merge-base',
] as const satisfies readonly GitArg[];

/** git arguments listing the files a pull request changes, renames with both paths. */
export const prNameStatusArgs = ({ base, head }: PrRange): readonly GitArg[] => [
  ...prDiffBase,
  '--name-status',
  base,
  head,
];

type PrFilePatch = PrRange & { readonly paths: readonly RelPath[] };

/** git arguments for one file of a pull request, in the shape of GitHub's diff whatever the user's config says. */
export const prPatchArgs = ({ base, head, paths }: PrFilePatch): readonly GitArg[] => [
  ...prDiffBase,
  '--unified=3',
  '--inter-hunk-context=0',
  '--src-prefix=a/',
  '--dst-prefix=b/',
  base,
  head,
  '--',
  ...paths,
];

/** git arguments for the diff of a file inside a commit (merge: against the first parent). */
export const commitDiffArgs = (hash: Hash, file: RelPath, origFile?: RelPath): readonly GitArg[] => {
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
export const switchArgs = (branch: RefName, remote: boolean): readonly GitArg[] =>
  remote ? ['switch', '--track', '--', `${REMOTE_REFS}${branch}`] : ['switch', '--', branch];

/** Name of the branch HEAD ends up on: `--track` drops the remote's name. */
export const switchedName = (branch: string, remote: boolean): string =>
  remote ? branch.replace(/^[^/]+\//, '') : branch;

type GraphScope = { readonly branch: RefName | undefined; readonly remotes: boolean };

/** Revisions of the graph's `git log`. */
export const graphScope = ({ branch, remotes }: GraphScope): readonly GitArg[] => {
  const remoteRefs: readonly GitArg[] = remotes ? ['--remotes'] : [];
  // `HEAD` after the refs to include a detached HEAD too; without a filter: all branches and tags.
  // `--end-of-options`: a branch name never becomes an option.
  return branch !== undefined ? ['--end-of-options', branch] : ['--branches', '--tags', ...remoteRefs, 'HEAD'];
};
