export type RepoStatus = {
  readonly name: string;
  readonly path: string;
  readonly branch: string;
  readonly detached: boolean;
  readonly upstream: string | undefined;
  readonly ahead: number;
  readonly behind: number;
  readonly staged: number;
  readonly unstaged: number;
  readonly untracked: number;
  readonly conflicts: number;
  readonly stash: number;
  readonly lastCommitAt: number | undefined;
  readonly lastCommitSubject: string;
  readonly error?: string;
};

export type AgentTarget = {
  readonly terminalId: string;
  readonly title: string | undefined;
  readonly agent: string | undefined;
  readonly state: string;
};

/** Esito del fetch di un repo: `error` assente = riuscito. */
export type FetchResult = {
  readonly name: string;
  readonly error?: string;
};

/** Motivo per cui un'apertura nel workspace non è riuscita (il pannello lo traduce). */
export type OpenFailure = 'no-workspace' | 'preview-dir-unsafe';

export type SkipReason = 'outside-trusted' | 'bad-git' | 'gitdir-outside' | 'risky-config' | 'config-error';

export type SkippedRepo = {
  readonly name: string;
  readonly path: string;
  readonly reason: SkipReason;
  readonly detail: string;
};

export type FileGroup = 'staged' | 'unstaged' | 'untracked' | 'conflict';

/** File con stato. */
export type FileEntry = {
  readonly path: string;
  readonly origPath?: string;
  /** Lettera di stato git (M, A, D, R, C, T, ?, U). */
  readonly code: string;
};

export type ChangedFile = FileEntry & {
  readonly group: FileGroup;
};

export type Branch = {
  /** Nome breve: `develop` oppure `origin/develop`. */
  readonly name: string;
  readonly remote: boolean;
  readonly current: boolean;
  readonly upstream: string | undefined;
  /** Esempio: `[ahead 1, behind 2]`. */
  readonly track: string;
  readonly at: number | undefined;
};

export type Commit = {
  readonly hash: string;
  readonly author: string;
  readonly at: number;
  readonly subject: string;
};

/** Commit che ha toccato un file; `path` è il nome del file in quel commit (rinomine incluse). */
export type FileCommit = Commit & {
  readonly path: string;
};

export type GraphRef = {
  readonly name: string;
  readonly kind: 'head' | 'remote' | 'tag';
  /** Branch su cui è HEAD. */
  readonly current?: boolean;
};

export type GraphCommit = Commit & {
  readonly parents: readonly string[];
  readonly refs: readonly GraphRef[];
};
