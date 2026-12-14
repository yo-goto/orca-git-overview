import { dirname } from 'node:path';

import { capDiff } from '../core/git/parse';
import type { GitArg, RepoDir, TrustedDir } from '../core/git/types';
import { errorField, errorText } from '../core/unknown';

import { createLimiter } from './limiter';
import { io } from './operations';
import { run } from './process';

export { run } from './process';

const GIT_ENV = {
  ...process.env,
  GIT_OPTIONAL_LOCKS: '0',
  GIT_TERMINAL_PROMPT: '0',
};
/** Separate queues: a slow fetch over ssh must not make the repos' status wait. */
const readSlot = createLimiter(6);
export const fetchSlot = createLimiter(3);

const READ_ONLY_CONFIG = [
  '-c',
  'core.hooksPath=/dev/null',
  '-c',
  'log.showSignature=false',
  '-c',
  'diff.submodule=short',
  '-c',
  'status.submoduleSummary=false',
  '-c',
  'submodule.recurse=false',
];

type GitOptions = {
  readonly timeout?: number;
  readonly slot?: ReturnType<typeof createLimiter>;
  readonly mode?: 'read' | 'write';
  readonly maxBuffer?: number;
};

/**
 * Runs git on a repo that may be untrusted: no fsmonitor (arbitrary command from
 * `.git/config`), no optional index locks (polling must not block the user).
 */
const exec = async (
  cwd: TrustedDir,
  args: readonly GitArg[],
  { timeout = 15_000, slot = readSlot, mode = 'read', maxBuffer = 8 << 20 }: GitOptions = {},
): Promise<string> => {
  try {
    const base = ['-c', 'core.fsmonitor=false', '-c', 'color.ui=never'];
    const { stdout } = await io(() =>
      slot(() =>
        // color.ui=never: with `always` in the user's config the diffs would arrive with ANSI codes.
        run('git', [...base, ...(mode === 'read' ? READ_ONLY_CONFIG : []), ...args], {
          cwd,
          timeout,
          killSignal: 'SIGKILL' as const,
          maxBuffer,
          env: { ...GIT_ENV, GIT_CEILING_DIRECTORIES: dirname(cwd) },
        }),
      ),
    );
    return stdout;
  } catch (e) {
    // ENOENT also when the folder (cwd) is missing: only `path === 'git'` means the executable is absent.
    if (errorField(e, 'code') === 'ENOENT' && errorField(e, 'path') === 'git') throw new Error('git not found in PATH');
    throw e;
  }
};

export const git: (cwd: RepoDir, args: readonly GitArg[], options?: GitOptions) => Promise<string> = exec;

/** The one command allowed before the config is vetted: listing it runs nothing from it. */
export const readConfig = (cwd: TrustedDir): Promise<string> => exec(cwd, ['config', '--list', '--show-scope', '-z']);

/**
 * Like `git`, but tolerates the two cases where stdout is still valid: exit code 1
 * (`diff --no-index` exits 1 if it differs) and a full buffer (the caller truncates to MAX_DIFF).
 */
const gitDiff = async (cwd: RepoDir, args: readonly GitArg[]): Promise<string> => {
  try {
    return await git(cwd, args);
  } catch (e) {
    const code = errorField(e, 'code');
    const stdout = errorText(e, 'stdout');
    const tolerated = code === 1 || code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER';
    if (tolerated && stdout !== undefined && stdout !== '') return stdout;
    throw e;
  }
};

export const cappedDiff = async (
  cwd: RepoDir,
  args: readonly GitArg[],
): Promise<{ diff: string; truncated: boolean }> => {
  return capDiff(await gitDiff(cwd, ['-c', 'core.quotepath=false', ...args]));
};

/** Enough for MAX_HITS lines of usual length: past it git is stopped and the answer says so. */
const GREP_BUFFER = 1 << 20;

/** `git grep`: exit code 1 means no match, a full buffer that git was stopped early. */
export const gitGrep = async (cwd: RepoDir, args: readonly GitArg[]): Promise<{ out: string; cut: boolean }> => {
  try {
    return { out: await git(cwd, args, { maxBuffer: GREP_BUFFER }), cut: false };
  } catch (e) {
    const code = errorField(e, 'code');
    const stdout = errorText(e, 'stdout') ?? '';
    if (code === 1) return { out: stdout, cut: false };
    if (code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return { out: stdout, cut: true };
    throw e;
  }
};
