declare const brand: unique symbol;

/** A string that passed a check. Only the type predicates next to each check create one. */
export type Brand<K extends string> = string & { readonly [brand]: Readonly<Record<K, true>> };

/** Folder whose path and git directories are inside the trust: only its config may be read. */
export type TrustedDir = Brand<'trusted-dir'>;
/** Trusted folder whose config cannot run commands. */
export type RepoDir = TrustedDir & Brand<'repo-dir'>;
export type RelPath = Brand<'rel-path'>;
export type Hash = Brand<'hash'>;
export type RefName = Brand<'ref-name'>;
/** A search word given to `git grep` right after `-e`. */
export type GrepPattern = Brand<'grep-pattern'>;

type GitWord =
  | 'add'
  | 'branch'
  | 'clean'
  | 'commit'
  | 'config'
  | 'diff'
  | 'fetch'
  | 'grep'
  | 'for-each-ref'
  | 'list'
  | 'log'
  | 'ls-files'
  | 'remote'
  | 'remove'
  | 'reset'
  | 'restore'
  | 'rev-parse'
  | 'rev-list'
  | 'show'
  | 'stash'
  | 'status'
  | 'switch'
  | 'worktree'
  | '.'
  | 'HEAD'
  | 'HEAD~1'
  | '/dev/null'
  | 'refs/heads'
  | 'refs/remotes'
  | 'core.quotepath=false';

/** One argument of git: a fixed word, an option written in the code, or a checked value. */
export type GitArg = GitWord | `-${string}` | `refs/remotes/${string}` | RelPath | Hash | RefName | GrepPattern;
