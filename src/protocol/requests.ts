import type {
  RepoStatus,
  AgentTarget,
  OpenOutcome,
  WriteOutcome,
  RevokeOutcome,
  SkippedRepo,
  ChangeGroup,
  FileEntry,
  DiffCandidate,
  TextDigest,
  ChangedFile,
  Branch,
  UndoOutcome,
  RemoveWorktreeOutcome,
  FileCommit,
  GraphCommit,
  GrepResult,
  PrOutcome,
} from './protocol';
import type { Revocation, TrustScope } from './trust';

declare module 'orca' {
  interface PluginPanelEvents {
    'trust.changed': { paths: readonly string[] };
  }
  interface PluginRequests {
    'repos.list': {
      output: {
        root: string;
        source: string;
        workspacePath: string;
        workspaceId?: string;
        blocked: '' | 'no-trusted-dirs' | 'root-untrusted';
        repos: readonly RepoStatus[];
        skipped: readonly SkippedRepo[];
        tookMs: number;
      };
    };
    /** The active workspace alone, without scanning its repos. */
    'workspace.active': {
      output: { workspaceId?: string };
    };
    /** One repo of the last scan, read again: after a write, instead of rescanning all of them. */
    'repo.status': {
      input: { path: string };
      output: RepoStatus;
    };
    'repo.files': {
      input: { path: string };
      output: { files: readonly ChangedFile[]; total: number };
    };
    'repo.tree': {
      input: { path: string };
      output: { paths: readonly string[]; dirs: readonly string[]; total: number };
    };
    /** Files holding every word of `query` (fixed strings, case ignored), optionally only under `paths`. */
    'repo.grep': {
      input: { path: string; query: string; paths?: readonly string[] };
      output: GrepResult;
    };
    'file.open': {
      input: { repoPath: string; file: string };
      output: OpenOutcome;
    };
    'file.reveal': {
      input: { repoPath: string; file: string };
      output: OpenOutcome;
    };
    'agents.targets': {
      output: { agents: readonly AgentTarget[]; chats: number };
    };
    'file.sendToAgent': {
      input: { repoPath: string; file: string; terminalId: string };
      output: { accepted: boolean };
    };
    /** Writes to .git (remote refs): only on an explicit user action. One repo per request. */
    'repo.fetch': {
      input: { path: string };
      output: WriteOutcome;
    };
    'file.diff': {
      input: { path: string; file: string; changeGroup: ChangeGroup };
      output: { diff: string; truncated: boolean };
    };
    /** The changed files of the focused workspace with this text, and how to lay out their diff. */
    'file.diff.find': {
      input: TextDigest;
      output: { candidates: readonly DiffCandidate[]; layout: 'auto' | 'split' | 'unified'; splitMinWidth: number };
    };
    /**
     * Writes `.repo-deck/<file-name>.gitdiff` (excluded via `.git/info/exclude`; same file name = tab reused) and opens it in the center tab.
     * With `hash` shows the diff of the file in that commit (`origFile` for renames), otherwise that of the working tree.
     */
    'file.diff.open': {
      input: {
        path: string;
        file: string;
        changeGroup: ChangeGroup;
        engine?: 'native' | 'plugin';
        hash?: string;
        origFile?: string;
      };
      output: OpenOutcome;
    };
    /** Appends a folder to the trustedDirs setting: only on an explicit user action. */
    'trust.add': {
      input: { path: string; restore?: Revocation };
      output: WriteOutcome;
    };
    'trust.revoke': {
      input: { path: string; scope: TrustScope };
      output: RevokeOutcome;
    };
    /** Writes the index (git add / git reset): only on an explicit user action. */
    'file.stage': {
      input: { path: string; files: readonly string[]; op: 'stage' | 'unstage' };
      output: WriteOutcome;
    };
    /** Discards the working-tree changes (git restore) or deletes the untracked files (git clean): only on an explicit user action. */
    'file.discard': {
      input: { path: string; files: readonly string[]; changeGroup: ChangeGroup };
      output: WriteOutcome;
    };
    /** Commits the staged changes (runs the repo's hooks): only on an explicit user action. */
    'repo.commit': {
      input: { path: string; message: string };
      output: WriteOutcome;
    };
    /**
     * Removes the last commit and leaves its changes staged (`reset --soft`). Refused for the first commit and
     * for merges. Rewrites history: only on an explicit user action.
     */
    'repo.undoCommit': {
      input: { path: string };
      output: UndoOutcome;
    };
    /** Creates an empty file or a folder (and the folders in between): only on an explicit user action. */
    'file.create': {
      input: { path: string; file: string; kind: 'file' | 'dir' };
      output: WriteOutcome;
    };
    /** Selects a file, a folder or (empty `file`) the repository in its parent folder in Finder. macOS only. */
    'file.revealInFinder': {
      input: { path: string; file: string };
      output: WriteOutcome;
    };
    /** Moves a file or a folder to the system Trash, never deleting it for good: only on an explicit user action. */
    'file.trash': {
      input: { path: string; file: string };
      output: WriteOutcome;
    };
    /**
     * Removes a linked worktree (`git worktree remove`, never forced: git refuses local changes, untracked files and
     * a lock). With `deleteBranch`, then deletes its branch only if merged (`git branch -d`, tried from each other
     * worktree). Refuses the main worktree. Only on an explicit user action.
     */
    'worktree.remove': {
      input: { path: string; deleteBranch: boolean };
      output: RemoveWorktreeOutcome;
    };
    'repo.branches': { input: { path: string }; output: { branches: readonly Branch[] } };
    /** Writes to .git (changes the branch): only on an explicit user action. */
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
      output: { commits: readonly GraphCommit[]; head?: string; hasMore: boolean };
    };
    'commit.detail': {
      input: { path: string; hash: string };
      output: { body: string; files: readonly FileEntry[] };
    };
    'commit.diff': {
      input: { path: string; hash: string; file: string; origFile?: string };
      output: { diff: string; truncated: boolean };
    };
    'repo.open': { input: { path: string }; output: OpenOutcome };
    /** Opens the description of a pull request as Markdown in the editor. */
    'pr.description.open': { input: { path: string; number: number }; output: OpenOutcome };
    /** Opens the base diff of one PR file in the existing diff editor. `base` and `head` are the PR's commits. */
    'pr.diff.open': {
      input: { path: string; number: number; base: string; head: string; file: string };
      output: OpenOutcome;
    };
    /** Writes to GitHub: marks one PR file as viewed or not, only on an explicit user action. */
    'pr.file.viewed': {
      input: { path: string; url: string; id: string; file: string; viewed: boolean };
      output: WriteOutcome;
    };
    /** The pull request of the checked-out branch, read with `gh` (read-only, network). */
    'repo.pr': { input: { path: string }; output: PrOutcome };
  }
}
