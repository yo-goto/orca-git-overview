import type {
  RepoStatus,
  AgentTarget,
  OpenFailure,
  SkippedRepo,
  FileGroup,
  FileEntry,
  ChangedFile,
  Branch,
  FileCommit,
  GraphCommit,
} from './protocol';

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
      output: { commits: readonly GraphCommit[]; head: string | undefined; hasMore: boolean };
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
