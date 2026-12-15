import type { CheckSummary, PrOutcome, PullRequest, PullRequestState } from '../protocol/protocol';

import { err, ok, type Result } from './result';
import { isRecord } from './unknown';

// oxfmt-ignore
export type PullRequestParseError =
  | { readonly type: 'invalid-json' }
  | { readonly type: 'malformed'; readonly field: string };

const malformed = (field: string): Result<never, PullRequestParseError> => err({ type: 'malformed', field });

const parseState = (raw: unknown): PullRequestState | undefined => {
  switch (raw) {
    case 'OPEN':
      return 'open';
    case 'CLOSED':
      return 'closed';
    case 'MERGED':
      return 'merged';
    default:
      return undefined;
  }
};

// A check is one of two GraphQL shapes (CheckRun, StatusContext); anything unreadable counts as pending.
const checkSummary = (entry: unknown): Exclude<CheckSummary, 'none'> => {
  if (!isRecord(entry)) return 'pending';
  if (entry.__typename === 'StatusContext') {
    if (entry.state === 'SUCCESS') return 'passing';
    return entry.state === 'FAILURE' || entry.state === 'ERROR' ? 'failing' : 'pending';
  }
  if (entry.status !== 'COMPLETED') return 'pending';
  switch (entry.conclusion) {
    case 'SUCCESS':
    case 'NEUTRAL':
    case 'SKIPPED':
      return 'passing';
    case 'FAILURE':
    case 'TIMED_OUT':
    case 'CANCELLED':
    case 'STARTUP_FAILURE':
    case 'ACTION_REQUIRED':
      return 'failing';
    default:
      return 'pending';
  }
};

const summarizeChecks = (rollup: unknown): CheckSummary => {
  if (!Array.isArray(rollup) || rollup.length === 0) return 'none';
  const all = rollup.map(checkSummary);
  if (all.includes('failing')) return 'failing';
  return all.includes('pending') ? 'pending' : 'passing';
};

/** Reads the output of `gh pr view --json number,title,state,isDraft,url,baseRefName,headRefName,statusCheckRollup`. */
export const parsePullRequest = (text: string): Result<PullRequest, PullRequestParseError> => {
  const value = ((): unknown => {
    try {
      return JSON.parse(text);
    } catch {
      return undefined;
    }
  })();
  if (value === undefined) return err({ type: 'invalid-json' });
  if (!isRecord(value) || Array.isArray(value)) return malformed('root');
  const { number, title, state, isDraft, url, baseRefName, headRefName } = value;
  if (typeof number !== 'number' || !Number.isInteger(number)) return malformed('number');
  if (typeof title !== 'string') return malformed('title');
  const parsedState = parseState(state);
  if (parsedState === undefined) return malformed('state');
  if (typeof isDraft !== 'boolean') return malformed('isDraft');
  if (typeof url !== 'string') return malformed('url');
  if (typeof baseRefName !== 'string') return malformed('baseRefName');
  if (typeof headRefName !== 'string') return malformed('headRefName');
  return ok({
    number,
    title,
    state: parsedState,
    isDraft,
    url,
    baseRefName,
    headRefName,
    checks: summarizeChecks(value.statusCheckRollup),
  });
};

/** What running `gh pr view` came to, as the worker saw it. */
// oxfmt-ignore
export type GhResult =
  | { readonly type: 'missing' }
  | { readonly type: 'ran'; readonly stdout: string }
  | { readonly type: 'failed'; readonly code: unknown; readonly stderr: string };

// `gh` exits with 4 when it has no login.
const GH_EXIT_AUTH = 4;

export const pullRequestOutcome = (result: GhResult): PrOutcome => {
  switch (result.type) {
    case 'missing':
      return { ok: false, reason: 'gh-missing', error: '' };
    case 'failed': {
      const error = result.stderr.trim();
      if (result.code === GH_EXIT_AUTH) return { ok: false, reason: 'unauthenticated', error };
      const reason = error.includes('no pull requests found') ? 'no-pull-request' : 'failed';
      return { ok: false, reason, error };
    }
    case 'ran': {
      const parsed = parsePullRequest(result.stdout);
      if (parsed.ok) return { ok: true, pr: parsed.value };
      const error = parsed.error.type === 'malformed' ? `malformed: ${parsed.error.field}` : parsed.error.type;
      return { ok: false, reason: 'unreadable', error };
    }
  }
};
