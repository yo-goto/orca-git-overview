export interface RepoStatus {
  readonly name: string;
  readonly path: string;
  readonly branch: string;
  readonly detached: boolean;
  readonly upstream: string | null;
  readonly ahead: number;
  readonly behind: number;
  readonly staged: number;
  readonly unstaged: number;
  readonly untracked: number;
  readonly conflicts: number;
  readonly stash: number;
  readonly lastCommitAt: number | null;
  readonly lastCommitSubject: string;
  readonly error?: string;
}

export interface AgentTarget {
  readonly terminalId: string;
  readonly title: string | null;
  readonly agent: string | null;
  readonly state: string;
}

/** Esito del fetch di un repo: `error` assente = riuscito. */
export interface FetchResult {
  readonly name: string;
  readonly error?: string;
}

/** Motivo per cui un'apertura nel workspace non è riuscita (il pannello lo traduce). */
export type OpenFailure = 'no-workspace' | 'preview-dir-unsafe';

export type SkipReason = 'outside-trusted' | 'bad-git' | 'gitdir-outside' | 'risky-config' | 'config-error';

export interface SkippedRepo {
  readonly name: string;
  readonly path: string;
  readonly reason: SkipReason;
  readonly detail: string;
}

export type FileGroup = 'staged' | 'unstaged' | 'untracked' | 'conflict';

/** File con stato. */
export interface FileEntry {
  readonly path: string;
  readonly origPath?: string;
  /** Lettera di stato git (M, A, D, R, C, T, ?, U). */
  readonly code: string;
}

export interface ChangedFile extends FileEntry {
  readonly group: FileGroup;
}

export interface Branch {
  /** Nome breve: `develop` oppure `origin/develop`. */
  readonly name: string;
  readonly remote: boolean;
  readonly current: boolean;
  readonly upstream: string | null;
  /** Esempio: `[ahead 1, behind 2]`. */
  readonly track: string;
  readonly at: number | null;
}

export interface Commit {
  readonly hash: string;
  readonly author: string;
  readonly at: number;
  readonly subject: string;
}

/** Commit che ha toccato un file; `path` è il nome del file in quel commit (rinomine incluse). */
export interface FileCommit extends Commit {
  readonly path: string;
}

export interface GraphRef {
  readonly name: string;
  readonly kind: 'head' | 'remote' | 'tag';
  /** Branch su cui è HEAD. */
  readonly current?: boolean;
}

export interface GraphCommit extends Commit {
  readonly parents: readonly string[];
  readonly refs: readonly GraphRef[];
}

declare module 'orca' {
  interface PluginRequests {
    'repos.list': {
      output: {
        root: string;
        source: string;
        workspacePath: string;
        blocked: '' | 'no-trusted-dirs' | 'root-untrusted';
        repos: readonly RepoStatus[];
        skipped: readonly SkippedRepo[];
        tookMs: number;
      };
    };
    'repo.files': {
      input: { path: string };
      output: { files: readonly ChangedFile[]; total: number };
    };
    'repo.tree': {
      input: { path: string };
      output: { paths: readonly string[]; dirs: readonly string[]; total: number };
    };
    'file.open': {
      input: { repoPath: string; file: string };
      output: { opened: boolean };
    };
    'file.reveal': {
      input: { repoPath: string; file: string };
      output: { opened: boolean };
    };
    'agents.targets': {
      output: { agents: readonly AgentTarget[]; chats: number };
    };
    'file.sendToAgent': {
      input: { repoPath: string; file: string; terminalId: string };
      output: { accepted: boolean };
    };
    /** Scrive su .git (refs remoti): solo su azione esplicita dell'utente. Un repo per richiesta. */
    'repo.fetch': {
      input: { path: string };
      output: { error?: string };
    };
    'file.diff': {
      input: { path: string; file: string; group: FileGroup };
      output: { diff: string; truncated: boolean };
    };
    /**
     * Scrive `.orca-overview/<nome-file>.gitdiff` (esclusa via `.git/info/exclude`; stesso nome file = tab riusato) e lo apre nel tab centrale.
     * Con `hash` mostra il diff del file in quel commit (`origFile` per le rinomine), altrimenti quello del working tree.
     */
    'file.diff.open': {
      input: {
        path: string;
        file: string;
        group: FileGroup;
        engine?: 'native' | 'plugin';
        hash?: string;
        origFile?: string;
      };
      output: { opened: boolean; reason?: OpenFailure };
    };
    /** Appends a folder to the trustedDirs setting: only on an explicit user action. */
    'trust.add': {
      input: { path: string };
      output: { error?: string };
    };
    /** Writes the index (git add / git reset): only on an explicit user action. */
    'file.stage': {
      input: { path: string; files: readonly string[]; op: 'stage' | 'unstage' };
      output: { error?: string };
    };
    /** Discards the working-tree changes (git restore) or deletes the untracked files (git clean): only on an explicit user action. */
    'file.discard': {
      input: { path: string; files: readonly string[]; group: FileGroup };
      output: { error?: string };
    };
    /** Commits the staged changes (runs the repo's hooks): only on an explicit user action. */
    'repo.commit': {
      input: { path: string; message: string };
      output: { error?: string };
    };
    /** Creates an empty file or a folder (and the folders in between): only on an explicit user action. */
    'file.create': {
      input: { path: string; file: string; kind: 'file' | 'dir' };
      output: { error?: string };
    };
    /** Moves a file or a folder to the system Trash, never deleting it for good: only on an explicit user action. */
    'file.trash': {
      input: { path: string; file: string };
      output: { error?: string };
    };
    'repo.branches': { input: { path: string }; output: { branches: readonly Branch[] } };
    /** Scrive su .git (cambia il branch): solo su azione esplicita dell'utente. */
    'repo.switch': {
      input: { path: string; branch: string; remote: boolean };
      output: { ok: boolean; message: string };
    };
    'file.log': {
      input: { path: string; file: string };
      output: { commits: readonly FileCommit[]; truncated: boolean };
    };
    'repo.graph': {
      input: { path: string; limit: number; remotes: boolean; branch?: string };
      output: { commits: readonly GraphCommit[]; head: string | null; hasMore: boolean };
    };
    'commit.detail': {
      input: { path: string; hash: string };
      output: { body: string; files: readonly FileEntry[] };
    };
    'commit.diff': {
      input: { path: string; hash: string; file: string; origFile?: string };
      output: { diff: string; truncated: boolean };
    };
    'repo.open': { input: { path: string }; output: { opened: boolean } };
  }
}
