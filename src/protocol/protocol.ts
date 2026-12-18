import type { Revocation } from './trust';

type RepoRef = { readonly name: string; readonly path: string };

export type UnreadableRepo = RepoRef & { readonly error: string };

export type ReadableRepo = RepoRef & {
  readonly error?: undefined;
  readonly branch: string;
  readonly detached: boolean;
  readonly upstream?: string;
  readonly ahead: number;
  readonly behind: number;
  readonly staged: number;
  readonly unstaged: number;
  readonly untracked: number;
  readonly conflicts: number;
  readonly stash: number;
  readonly lastCommitAt?: number;
  readonly lastCommitSubject: string;
  /** A worktree git lists after the main one: only these can be removed. */
  readonly linkedWorktree: boolean;
};

export type RepoStatus = ReadableRepo | UnreadableRepo;

export type AgentTarget = {
  readonly terminalId: string;
  readonly title?: string;
  readonly agent?: string;
  readonly state: string;
};

/** Outcome of a write request: on failure, the text to show the user. */
// oxfmt-ignore
export type WriteOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string };

/** Outcome of undoing the last commit: on success, the message of the commit that was undone. */
// oxfmt-ignore
export type UndoOutcome =
  | { readonly ok: true; readonly message: string }
  | { readonly ok: false; readonly error: string };

// oxfmt-ignore
export type BranchDeletion =
  | { readonly deleted: true }
  | { readonly deleted: false; readonly reason: string };

/** Outcome of removing a worktree: `branch` is undefined when its branch was not to be deleted, or it had none. */
// oxfmt-ignore
export type RemoveWorktreeOutcome =
  | { readonly ok: true; readonly branch: BranchDeletion | undefined }
  | { readonly ok: false; readonly error: string };

// oxfmt-ignore
export type RevokeOutcome =
  | { readonly ok: true; readonly paths: readonly string[] }
  | { readonly ok: false; readonly error: string };

/** Outcome of the fetch of one repo. */
export type FetchResult = {
  readonly name: string;
  readonly outcome: WriteOutcome;
};

/** Why opening in the workspace failed (the panel turns it into text). */
export type OpenFailure = 'no-workspace' | 'preview-dir-unsafe';

// oxfmt-ignore
export type OpenOutcome =
  | { readonly opened: true }
  | { readonly opened: false; readonly reason: OpenFailure };

export type PullRequestState = 'open' | 'closed' | 'merged';
export type CheckState = 'pending' | 'passing' | 'failing';
export type CheckSummary = 'none' | CheckState;

export type Check = {
  readonly name: string;
  readonly state: CheckState;
  /** The log of the check, an http(s) URL. */
  readonly url?: string;
  /** How long the finished check ran. */
  readonly seconds?: number;
};

/** `changed`: marked as viewed, then the file changed (GitHub's `DISMISSED`). */
export type ViewedState = 'unviewed' | 'viewed' | 'changed';

export type PrFile = FileEntry & {
  readonly viewed: ViewedState;
  readonly additions: number;
  readonly deletions: number;
};

export type PrCommit = {
  readonly oid: string;
  readonly headline: string;
  readonly author: string;
  /** Commit time in ms. */
  readonly time?: number;
};

export type PullRequest = {
  /** The GraphQL node id, which the viewed mutations take. */
  readonly id: string;
  readonly number: number;
  readonly title: string;
  readonly state: PullRequestState;
  readonly isDraft: boolean;
  readonly url: string;
  readonly baseRefName: string;
  readonly headRefName: string;
  readonly baseRefOid: string;
  readonly headRefOid: string;
  readonly files: readonly PrFile[];
  readonly commits: readonly PrCommit[];
  readonly totalFiles: number;
  readonly body: string;
  readonly checks: readonly Check[];
};

/** Why the pull request of a branch could not be read (the panel turns it into text). */
export type PrFailure = 'disabled' | 'gh-missing' | 'unauthenticated' | 'no-pull-request' | 'unreadable' | 'failed';

// oxfmt-ignore
export type PrOutcome =
  | { readonly ok: true; readonly pr: PullRequest; readonly unpushed?: number }
  | { readonly ok: false; readonly reason: PrFailure; readonly error: string };

export type SkipReason =
  | 'outside-trusted'
  | 'bad-git'
  | 'gitdir-outside'
  | 'risky-config'
  | 'config-error'
  | 'trust-revoked';

export type SkippedRepo = {
  readonly name: string;
  readonly path: string;
  readonly reason: SkipReason;
  readonly detail: string;
  readonly revocation?: Revocation;
};

export type ChangeGroup = 'staged' | 'unstaged' | 'untracked' | 'conflict';

/** What identifies the text of an editor document without sending it. */
export type TextDigest = { readonly length: number; readonly hash: string };

/** A changed file whose working-tree text is that of the editor document. */
export type DiffCandidate = {
  readonly repoPath: string;
  readonly repoName: string;
  readonly file: string;
  readonly changeGroup: ChangeGroup;
};

/** A file with its state. */
export type FileEntry = {
  readonly path: string;
  readonly origPath?: string;
  /** git state letter (M, A, D, R, C, T, ?, U). */
  readonly statusLetter: string;
};

export type ChangedFile = FileEntry & {
  readonly changeGroup: ChangeGroup;
};

export type Branch = {
  /** Short name: `develop` or `origin/develop`. */
  readonly name: string;
  readonly remote: boolean;
  readonly current: boolean;
  readonly upstream?: string;
  /** Example: `[ahead 1, behind 2]`. */
  readonly track: string;
  readonly at?: number;
};

export type Commit = {
  readonly hash: string;
  readonly author: string;
  readonly at: number;
  readonly subject: string;
};

/** Commit that touched a file; `path` is the name of the file in that commit (renames included). */
export type FileCommit = Commit & {
  readonly path: string;
};

export type GraphRef = {
  readonly name: string;
  readonly kind: 'head' | 'remote' | 'tag';
  /** Branch HEAD is on. */
  readonly current?: boolean;
};

export type GraphCommit = Commit & {
  readonly parents: readonly string[];
  readonly refs: readonly GraphRef[];
};

/** A line found by the content search; a long one is cut around its first match. */
export type Hit = {
  readonly line: number;
  readonly text: string;
  readonly cutStart: boolean;
  readonly cutEnd: boolean;
};

export type HitFile = {
  readonly path: string;
  readonly hits: readonly Hit[];
};

/** `truncated`: lines are missing past the cap or because git was stopped. */
export type GrepResult = {
  readonly files: readonly HitFile[];
  readonly truncated: boolean;
};
