import type { PrOutcome, WriteOutcome } from '../protocol/protocol';

import type { RepoDir } from '../core/git/types';
import { parsePrFilePages, prAddress, pullRequestOutcome, type GhResult } from '../core/pr';
import { errorField, errorText } from '../core/unknown';

import { findBinary } from './binary';
import { run } from './process';

const GH_DIRS = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'];
const PR_FIELDS =
  'id,number,title,state,isDraft,url,baseRefName,headRefName,statusCheckRollup,baseRefOid,headRefOid,changedFiles,body,commits';

// `gh pr view` neither lists more than 100 files nor tells which were viewed.
const FILES_QUERY = `query($owner:String!,$repo:String!,$number:Int!,$endCursor:String){
  repository(owner:$owner,name:$repo){pullRequest(number:$number){files(first:100,after:$endCursor){
    pageInfo{hasNextPage endCursor}
    nodes{path changeType additions deletions viewerViewedState}
  }}}
}`;

const viewedMutation = (viewed: boolean): string =>
  `mutation($id:ID!,$file:String!){${viewed ? 'markFileAsViewed' : 'unmarkFileAsViewed'}(input:{pullRequestId:$id,path:$file}){clientMutationId}}`;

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

const failureText = (e: unknown): string => {
  const stderr = errorText(e, 'stderr')?.trim();
  return stderr !== undefined && stderr !== '' ? stderr : (errorText(e, 'message') ?? 'gh failed');
};

type GraphqlCall = {
  readonly bin: string;
  readonly cwd: RepoDir;
  readonly host: string;
  readonly args: readonly string[];
};

/** `gh api graphql` against the host of the pull request. */
const graphql = async ({ bin, cwd, host, args }: GraphqlCall): Promise<string> => {
  const { stdout } = await run(bin, ['api', 'graphql', '--hostname', host, ...args], {
    cwd,
    env: GH_ENV,
    timeout: 20_000,
    maxBuffer: 8 << 20,
  });
  return stdout;
};

/** Read-only: asks GitHub for the pull request of the branch checked out in `repo`. */
export const readPullRequest = async (repoDir: RepoDir): Promise<PrOutcome> => {
  const bin = await findBinary('gh', GH_DIRS);
  if (bin === undefined) return { ok: false, reason: 'gh-missing', error: '' };
  const result = await run(bin, ['pr', 'view', '--json', PR_FIELDS], {
    cwd: repoDir,
    env: GH_ENV,
    timeout: 20_000,
    maxBuffer: 1 << 20,
  }).then(
    ({ stdout }): GhResult => ({ type: 'ran', stdout }),
    (e: unknown): GhResult => ({ type: 'failed', code: errorField(e, 'code'), stderr: failureText(e) }),
  );
  const outcome = pullRequestOutcome(result);
  if (!outcome.ok) return outcome;
  const address = prAddress(outcome.pr.url);
  if (address === undefined || address.number !== outcome.pr.number)
    return { ok: false, reason: 'unreadable', error: 'Invalid pull request URL' };
  try {
    const args = [
      '--paginate',
      '--slurp',
      '-f',
      `query=${FILES_QUERY}`,
      '-f',
      `owner=${address.owner}`,
      '-f',
      `repo=${address.repo}`,
      '-F',
      `number=${address.number}`,
    ];
    const stdout = await graphql({ bin, cwd: repoDir, host: address.host, args });
    const files = parsePrFilePages(stdout);
    if (!files.ok || files.value.length !== outcome.pr.totalFiles)
      return { ok: false, reason: 'unreadable', error: 'GitHub returned an incomplete file list' };
    return { ok: true, pr: { ...outcome.pr, files: files.value } };
  } catch (e) {
    return { ok: false, reason: 'failed', error: failureText(e) };
  }
};

export type ViewedChange = {
  readonly url: string;
  readonly id: string;
  readonly file: string;
  readonly viewed: boolean;
};

/** Writes to GitHub: the viewed mark of one file, seen only by the logged-in user. */
export const writeFileViewed = async (
  repoDir: RepoDir,
  { url, id, file, viewed }: ViewedChange,
): Promise<WriteOutcome> => {
  const address = prAddress(url);
  if (address === undefined) throw new Error('invalid pull request URL');
  const bin = await findBinary('gh', GH_DIRS);
  if (bin === undefined) return { ok: false, error: 'GitHub CLI (gh) was not found' };
  // `-f` passes the text as is; `-F` would read a file for a value starting with `@`.
  const args = ['-f', `query=${viewedMutation(viewed)}`, '-f', `id=${id}`, '-f', `file=${file}`];
  return graphql({ bin, cwd: repoDir, host: address.host, args }).then(
    (): WriteOutcome => ({ ok: true }),
    (e: unknown): WriteOutcome => ({ ok: false, error: failureText(e) }),
  );
};

export const assertPrNumber = (number: number): void => {
  if (!Number.isSafeInteger(number) || number <= 0) throw new Error('invalid pull request number');
};

type PrCommand = { readonly repo: RepoDir; readonly number: number; readonly args: (number: string) => string[] };

const runForPr = async ({ repo, number, args }: PrCommand): Promise<string> => {
  assertPrNumber(number);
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
