import type { PrOutcome } from '../protocol/protocol';

import type { RepoDir } from '../core/git/types';
import { pullRequestOutcome, type GhResult } from '../core/pr';
import { errorField, errorText } from '../core/unknown';

import { findBinary } from './binary';
import { run } from './process';

const GH_DIRS = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'];
const PR_FIELDS = 'number,title,state,isDraft,url,baseRefName,headRefName,statusCheckRollup';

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
export const readPullRequest = async (repo: RepoDir): Promise<PrOutcome> => {
  const bin = await findBinary('gh', GH_DIRS);
  if (bin === undefined) return pullRequestOutcome({ type: 'missing' });
  const result = await run(bin, ['pr', 'view', '--json', PR_FIELDS], {
    cwd: repo,
    env: GH_ENV,
    timeout: 20_000,
    maxBuffer: 1 << 20,
  }).then(
    ({ stdout }): GhResult => ({ type: 'ran', stdout }),
    (e: unknown): GhResult => ({ type: 'failed', code: errorField(e, 'code'), stderr: errorText(e, 'stderr') ?? '' }),
  );
  return pullRequestOutcome(result);
};
