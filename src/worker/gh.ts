import type { PrOutcome } from '../protocol/protocol';

import type { RepoDir } from '../core/git/types';
import { parsePrFilePages, pullRequestOutcome, type GhResult } from '../core/pr';
import { errorField, errorText } from '../core/unknown';

import { findBinary } from './binary';
import { run } from './process';

const GH_DIRS = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'];
const PR_FIELDS =
  'number,title,state,isDraft,url,baseRefName,headRefName,statusCheckRollup,headRefOid,files,changedFiles,body,commits';

// No prompts, no update notices, no pager: gh runs without a terminal.
const GH_ENV = {
  ...process.env,
  GH_PROMPT_DISABLED: '1',
  GH_NO_UPDATE_NOTIFIER: '1',
  GH_NO_EXTENSION_UPDATE_NOTIFIER: '1',
  GH_PAGER: 'cat',
  GIT_TERMINAL_PROMPT: '0',
  NO_COLOR: '1',
};

/** Read-only: asks GitHub for the pull request of the branch checked out in `repo`. */
export const readPullRequest = async (repoDir: RepoDir): Promise<PrOutcome> => {
  const bin = await findBinary('gh', GH_DIRS);
  if (bin === undefined) return pullRequestOutcome({ type: 'missing' });
  const result = await run(bin, ['pr', 'view', '--json', PR_FIELDS], {
    cwd: repoDir,
    env: GH_ENV,
    timeout: 20_000,
    maxBuffer: 1 << 20,
  }).then(
    ({ stdout }): GhResult => ({ type: 'ran', stdout }),
    (e: unknown): GhResult => {
      const stderr = errorText(e, 'stderr');
      return {
        type: 'failed',
        code: errorField(e, 'code'),
        stderr: stderr !== undefined && stderr !== '' ? stderr : (errorText(e, 'message') ?? 'gh failed'),
      };
    },
  );
  const outcome = pullRequestOutcome(result);
  if (!outcome.ok || outcome.pr.files.length === outcome.pr.totalFiles) return outcome;
  try {
    const url = new URL(outcome.pr.url);
    const repo = /^\/([^/]+)\/([^/]+)\/pull\/([1-9]\d*)$/.exec(url.pathname);
    if (url.protocol !== 'https:' || repo === null || Number(repo[3]) !== outcome.pr.number)
      throw new Error('Invalid pull request URL');
    const endpoint = `repos/${repo[1]}/${repo[2]}/pulls/${outcome.pr.number}/files?per_page=100`;
    const { stdout } = await run(bin, ['api', '--paginate', '--slurp', '--hostname', url.host, endpoint], {
      cwd: repoDir,
      env: GH_ENV,
      timeout: 20_000,
      maxBuffer: 8 << 20,
    });
    const files = parsePrFilePages(stdout);
    if (!files.ok || files.value.length !== outcome.pr.totalFiles)
      return { ok: false, reason: 'unreadable', error: 'GitHub returned an incomplete file list' };
    return { ...outcome, pr: { ...outcome.pr, files: files.value } };
  } catch (e) {
    return { ok: false, reason: 'failed', error: errorText(e, 'message') ?? 'Could not read the complete file list' };
  }
};

type PrCommand = { readonly repo: RepoDir; readonly number: number; readonly args: (number: string) => string[] };

const runForPr = async ({ repo, number, args }: PrCommand): Promise<string> => {
  if (!Number.isSafeInteger(number) || number <= 0) throw new Error('invalid pull request number');
  const bin = await findBinary('gh', GH_DIRS);
  if (bin === undefined) throw new Error('GitHub CLI (gh) was not found');
  const { stdout } = await run(bin, args(String(number)), {
    cwd: repo,
    env: GH_ENV,
    timeout: 20_000,
    maxBuffer: 8 << 20,
  });
  return stdout;
};

export const readPrDiff = (repo: RepoDir, number: number): Promise<string> =>
  runForPr({ repo, number, args: (n) => ['pr', 'diff', n, '--color', 'never'] });

export const readPrDescription = (repo: RepoDir, number: number): Promise<string> =>
  runForPr({ repo, number, args: (n) => ['pr', 'view', n, '--json', 'title,body'] });
