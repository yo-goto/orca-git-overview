import type {
  Check,
  CheckState,
  CheckSummary,
  PrCommit,
  PrFile,
  PrOutcome,
  PullRequest,
  PullRequestState,
  ViewedState,
} from '../protocol/protocol';

import { isHash } from './git/args';
import { unquoteC } from './git/quote';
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
const checkState = (entry: Readonly<Record<string, unknown>>): CheckState => {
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

const elapsedSeconds = (from: unknown, to: unknown): number | undefined => {
  if (typeof from !== 'string' || typeof to !== 'string') return undefined;
  const ms = Date.parse(to) - Date.parse(from);
  return ms >= 0 ? Math.round(ms / 1000) : undefined;
};

const parseCheck = (raw: unknown): Check => {
  if (!isRecord(raw)) return { name: '', state: 'pending' };
  const name = [raw.name, raw.context].find((v) => typeof v === 'string');
  const url = [raw.detailsUrl, raw.targetUrl].find((v) => typeof v === 'string' && /^https?:\/\//.test(v));
  const state = checkState(raw);
  const seconds = state === 'pending' ? undefined : elapsedSeconds(raw.startedAt, raw.completedAt);
  return {
    name: typeof name === 'string' ? name : '',
    state,
    ...(typeof url === 'string' ? { url } : {}),
    ...(seconds !== undefined ? { seconds } : {}),
  };
};

export const countChecks = (checks: readonly Check[]): Readonly<Record<CheckState, number>> => {
  const count = (state: CheckState): number => checks.filter((check) => check.state === state).length;
  return { passing: count('passing'), pending: count('pending'), failing: count('failing') };
};

export const checkSummary = (checks: readonly Check[]): CheckSummary => {
  if (checks.length === 0) return 'none';
  const { failing, pending } = countChecks(checks);
  if (failing > 0) return 'failing';
  return pending > 0 ? 'pending' : 'passing';
};

// GraphQL's `PatchStatus`; anything not listed is a modification.
const STATUS_LETTER: Readonly<Record<string, string>> = {
  added: 'A',
  deleted: 'D',
  renamed: 'R',
  copied: 'C',
};

const VIEWED_STATE: Readonly<Record<string, ViewedState>> = {
  UNVIEWED: 'unviewed',
  VIEWED: 'viewed',
  DISMISSED: 'changed',
};

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

const parseFile = (raw: unknown): PrFile | undefined => {
  if (!isRecord(raw)) return undefined;
  const { path, changeType, additions, deletions, viewerViewedState: state } = raw;
  if (typeof path !== 'string' || typeof changeType !== 'string' || !isCount(additions) || !isCount(deletions))
    return undefined;
  if (typeof state !== 'string' || !Object.hasOwn(VIEWED_STATE, state)) return undefined;
  const viewed = VIEWED_STATE[state];
  if (viewed === undefined) return undefined;
  const key = changeType.toLowerCase();
  const statusLetter = Object.hasOwn(STATUS_LETTER, key) ? (STATUS_LETTER[key] ?? 'M') : 'M';
  return { path, statusLetter, additions, deletions, viewed };
};

const parseCommit = (raw: unknown): PrCommit | undefined => {
  if (!isRecord(raw)) return undefined;
  const { oid, messageHeadline, committedDate, authors } = raw;
  if (typeof oid !== 'string' || !isHash(oid) || typeof messageHeadline !== 'string') return undefined;
  const first: unknown = Array.isArray(authors) ? authors[0] : undefined;
  const author = isRecord(first) ? [first.login, first.name].find((v) => typeof v === 'string' && v !== '') : undefined;
  const time = typeof committedDate === 'string' ? Date.parse(committedDate) : Number.NaN;
  return {
    oid,
    headline: messageHeadline,
    author: typeof author === 'string' ? author : '',
    ...(Number.isNaN(time) ? {} : { time }),
  };
};

const allOf = <T>(list: readonly (T | undefined)[]): readonly T[] | undefined => {
  const found = list.filter((v) => v !== undefined);
  return found.length === list.length ? found : undefined;
};

export const lineTotals = (files: readonly PrFile[]): Pick<PrFile, 'additions' | 'deletions'> => ({
  additions: files.reduce((sum, file) => sum + file.additions, 0),
  deletions: files.reduce((sum, file) => sum + file.deletions, 0),
});

/** What `gh pr view` tells; the files come from `parsePrFilePages`. */
export type PullRequestHead = Omit<PullRequest, 'files'>;

/** Reads the output of `gh pr view --json id,number,title,state,isDraft,url,baseRefName,headRefName,statusCheckRollup,baseRefOid,headRefOid,changedFiles,body,commits`. */
export const parsePullRequest = (text: string): Result<PullRequestHead, PullRequestParseError> => {
  const value = ((): unknown => {
    try {
      return JSON.parse(text);
    } catch {
      return undefined;
    }
  })();
  if (value === undefined) return err({ type: 'invalid-json' });
  if (!isRecord(value) || Array.isArray(value)) return malformed('root');
  const { id, number, title, state, isDraft, url, baseRefName, headRefName, changedFiles, body, commits } = value;
  const { baseRefOid, headRefOid } = value;
  if (typeof id !== 'string' || !isNodeId(id)) return malformed('id');
  if (typeof number !== 'number' || !Number.isInteger(number)) return malformed('number');
  if (typeof title !== 'string') return malformed('title');
  const parsedState = parseState(state);
  if (parsedState === undefined) return malformed('state');
  if (typeof isDraft !== 'boolean') return malformed('isDraft');
  if (typeof url !== 'string') return malformed('url');
  if (typeof baseRefName !== 'string') return malformed('baseRefName');
  if (typeof headRefName !== 'string') return malformed('headRefName');
  if (typeof baseRefOid !== 'string' || !isHash(baseRefOid)) return malformed('baseRefOid');
  if (typeof headRefOid !== 'string' || !isHash(headRefOid)) return malformed('headRefOid');
  const parsedCommits = Array.isArray(commits) ? allOf(commits.map(parseCommit)) : undefined;
  if (parsedCommits === undefined) return malformed('commits');
  if (typeof changedFiles !== 'number' || !Number.isSafeInteger(changedFiles) || changedFiles < 0)
    return malformed('changedFiles');
  if (body !== undefined && body !== null && typeof body !== 'string') return malformed('body');
  return ok({
    id,
    number,
    title,
    state: parsedState,
    isDraft,
    url,
    baseRefName,
    headRefName,
    baseRefOid,
    headRefOid,
    commits: parsedCommits,
    totalFiles: changedFiles,
    body: typeof body === 'string' ? body : '',
    checks: Array.isArray(value.statusCheckRollup) ? value.statusCheckRollup.map(parseCheck) : [],
  });
};

export type PullRequestStatus = 'draft' | PullRequestState;

/** A draft is told apart only while the pull request is open. */
export const pullRequestStatus = ({ state, isDraft }: Pick<PullRequest, 'state' | 'isDraft'>): PullRequestStatus =>
  state === 'open' && isDraft ? 'draft' : state;

/** What running `gh pr view` came to, as the worker saw it. */
// oxfmt-ignore
export type GhResult =
  | { readonly type: 'missing' }
  | { readonly type: 'ran'; readonly stdout: string }
  | { readonly type: 'failed'; readonly code: unknown; readonly stderr: string };

// `gh` exits with 4 when it has no login.
const GH_EXIT_AUTH = 4;

// oxfmt-ignore
export type PrHeadOutcome =
  | { readonly ok: true; readonly pr: PullRequestHead }
  | Extract<PrOutcome, { readonly ok: false }>;

export const pullRequestOutcome = (result: GhResult): PrHeadOutcome => {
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

export const unpushedCount = (text: string | undefined): number | undefined => {
  if (text === undefined || !/^\d+$/.test(text.trim())) return undefined;
  const n = Number(text.trim());
  return Number.isSafeInteger(n) ? n : undefined;
};

const labelPath = (line: string): string => unquoteC(line.slice(4).split('\t')[0] ?? '').slice(2);

const patchPath = (patch: string): string | undefined => {
  const lines = patch.split('\n');
  const renamed = lines.find((line) => line.startsWith('rename to '));
  if (renamed !== undefined) return unquoteC(renamed.slice(10));
  const added = lines.find((line) => line.startsWith('+++ '));
  if (added !== undefined && added !== '+++ /dev/null') return labelPath(added);
  const removed = lines.find((line) => line.startsWith('--- '));
  if (removed !== undefined && removed !== '--- /dev/null') return labelPath(removed);
  const header = lines[0]?.slice(11) ?? '';
  const quoted = /^"(?:\\.|[^"\\])*" ("(?:\\.|[^"\\])*")$/.exec(header);
  if (quoted?.[1] !== undefined) return unquoteC(quoted[1]).slice(2);
  // A binary change without rename metadata has the same path on both sides, including spaces.
  const path = header.slice(2, (header.length - 1) / 2);
  return header === `a/${path} b/${path}` ? path : undefined;
};

export const prFileDiff = (diff: string, file: string): string | undefined =>
  diff.split(/(?=^diff --git )/m).find((patch) => patch.startsWith('diff --git ') && patchPath(patch) === file);

/** The output of `gh pr view --json title,body` as the Markdown document shown in the editor. */
export const prDescriptionMarkdown = (text: string, number: number): Result<string, 'invalid-description'> => {
  try {
    const value: unknown = JSON.parse(text);
    if (!isRecord(value) || typeof value.title !== 'string') return err('invalid-description');
    const body = typeof value.body === 'string' ? value.body : '';
    const title = value.title.replace(/[\r\n]+/g, ' ');
    return ok(`# ${title} (#${number})\n\n${body}`.replace(/\r\n?/g, '\n').trimEnd() + '\n');
  } catch {
    return err('invalid-description');
  }
};

/** Reads `gh api graphql --paginate --slurp` of the files of a pull request. */
export const parsePrFilePages = (text: string): Result<readonly PrFile[], 'invalid-files'> => {
  try {
    const pages: unknown = JSON.parse(text);
    if (!Array.isArray(pages)) return err('invalid-files');
    const lists = allOf(
      pages.map((page: unknown) => {
        const nodes = ['data', 'repository', 'pullRequest', 'files', 'nodes'].reduce(
          (value: unknown, key) => (isRecord(value) ? value[key] : undefined),
          page,
        );
        return Array.isArray(nodes) ? (nodes as readonly unknown[]) : undefined;
      }),
    );
    const files = lists === undefined ? undefined : allOf(lists.flat().map(parseFile));
    return files === undefined ? err('invalid-files') : ok(files);
  } catch {
    return err('invalid-files');
  }
};

export type PrAddress = {
  readonly host: string;
  readonly owner: string;
  readonly repo: string;
  readonly number: number;
};

/** Where the pull request of a web URL lives, for `gh api`. */
export const prAddress = (url: string): PrAddress | undefined => {
  const match = /^https:\/\/([A-Za-z0-9.-]+(?::\d+)?)\/([\w.-]+)\/([\w.-]+)\/pull\/([1-9]\d*)$/.exec(url);
  if (match === null) return undefined;
  const [, host = '', owner = '', repo = '', number = ''] = match;
  return { host, owner, repo, number: Number(number) };
};

/** A GraphQL node id, in the current or the older base64 spelling. */
export const isNodeId = (id: string): boolean => /^[\w=-]+$/.test(id);
