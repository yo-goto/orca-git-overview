import { execFile } from 'node:child_process';
import { appendFile, lstat, mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import type { OrcaWorkerApi } from 'orca/worker';

import type {
  AgentTarget,
  FileGroup,
  OpenOutcome,
  RepoStatus,
  SkippedRepo,
  SkipReason,
  WriteOutcome,
} from '../protocol/protocol';

import { parseLayout, parseSplitMinWidth, type DiffPayload } from '../core/diff/diff';
import {
  clampDepth,
  clampLimit,
  commitDiffArgs as coreCommitDiffArgs,
  diffArgs as coreDiffArgs,
  discardArgs as coreDiscardArgs,
  isHash,
  isRelPath,
  stageArgs as coreStageArgs,
  MAX_FILES,
  type ArgsError,
} from '../core/git/args';
import {
  capDiff,
  gitErrorLine,
  parseBranches,
  REMOTE_REFS,
  parseFileLog,
  parseFiles,
  parseGraphLog,
  parseNameStatus,
  parseStatus,
} from '../core/git/parse';
import {
  appendTrustedDir,
  type AutoTrust,
  autoTrusts,
  insideAny,
  isInside,
  parseAutoTrust,
  parseConfigZ,
  parseGitFile,
  parseTrustedDirs,
  parseWorktreesZ,
  riskyConfigKeys,
} from '../core/git/safety';
import { t } from '../core/i18n/i18n';
import { agentRef } from '../core/repo/explorer';
import { emptyDirs } from '../core/repo/filetree';
import { newEntryPath } from '../core/repo/newentry';
import { statusBarState, summarize } from '../core/repo/summary';
import { pickWorkspace, type WsPick } from '../core/repo/workspace';
import { err, ok, type Result } from '../core/result';
import { nonEmpty } from '../core/text';
import { errorField, errorMessage, errorText, isRecord } from '../core/unknown';

import { createLimiter } from './limiter';

const run = promisify(execFile);

export const system = {
  trash: async (path: string): Promise<void> => {
    await run('/usr/bin/trash', [path], { timeout: 60_000 });
  },
};
const STATUS_BAR_POLL_MS = 120_000;

const GIT_ENV = {
  ...process.env,
  GIT_OPTIONAL_LOCKS: '0',
  GIT_TERMINAL_PROMPT: '0',
};
const MAX_TREE = 5000;
const GRAPH_MAX = 2000;
/** Separate queues: a slow fetch over ssh must not make the repos' status wait. */
const readSlot = createLimiter(6);
const fetchSlot = createLimiter(3);

const READ_ONLY_CONFIG = [
  '-c',
  'core.hooksPath=/dev/null',
  '-c',
  'log.showSignature=false',
  '-c',
  'diff.submodule=short',
  '-c',
  'status.submoduleSummary=false',
  '-c',
  'submodule.recurse=false',
];

type GitOptions = {
  readonly timeout?: number;
  readonly slot?: ReturnType<typeof createLimiter>;
  readonly mode?: 'read' | 'write';
};

/**
 * Runs git on a repo that may be untrusted: no fsmonitor (arbitrary command from
 * `.git/config`), no optional index locks (polling must not block the user).
 */
const git = async (
  cwd: string,
  args: readonly string[],
  { timeout = 15_000, slot = readSlot, mode = 'read' }: GitOptions = {},
): Promise<string> => {
  try {
    const base = ['-c', 'core.fsmonitor=false', '-c', 'color.ui=never'];
    const { stdout } = await slot(() =>
      // color.ui=never: with `always` in the user's config the diffs would arrive with ANSI codes.
      run('git', [...base, ...(mode === 'read' ? READ_ONLY_CONFIG : []), ...args], {
        cwd,
        timeout,
        killSignal: 'SIGKILL' as const,
        maxBuffer: 8 << 20,
        env: { ...GIT_ENV, GIT_CEILING_DIRECTORIES: dirname(cwd) },
      }),
    );
    return stdout;
  } catch (e) {
    // ENOENT also when the folder (cwd) is missing: only `path === 'git'` means the executable is absent.
    if (errorField(e, 'code') === 'ENOENT' && errorField(e, 'path') === 'git') throw new Error('git not found in PATH');
    throw e;
  }
};

const ARGS_ERROR_MESSAGE: Readonly<Record<ArgsError, string>> = {
  'invalid-path': 'invalid path',
  'invalid-operation': 'invalid operation',
};

const unwrap = <T>(result: Result<T, ArgsError>): T => {
  if (!result.ok) throw new Error(ARGS_ERROR_MESSAGE[result.error]);
  return result.value;
};

export const assertHash = (hash: string): string => {
  if (!isHash(hash)) throw new Error('invalid commit hash');
  return hash;
};

export const assertRel = (file: string): string => {
  if (!isRelPath(file, isAbsolute)) throw new Error('invalid path');
  return file;
};

export const stageArgs = (op: string, files: readonly string[]): readonly string[] =>
  unwrap(coreStageArgs(op, files, isAbsolute));

export const discardArgs = (group: string, files: readonly string[]): readonly string[] =>
  unwrap(coreDiscardArgs(group, files, isAbsolute));

export type Candidate = { name: string; path: string };

export const repoStatus = async ({ name, path }: Candidate): Promise<RepoStatus> => {
  try {
    const [st, stash, log] = await Promise.all([
      git(path, ['status', '--porcelain=v2', '--branch', '--ignore-submodules=all']),
      git(path, ['stash', 'list']),
      git(path, ['log', '-1', '--format=%ct%x09%s']).catch(() => ''),
    ]);
    const [ct, ...subj] = log.trim().split('\t');
    return {
      name,
      path,
      ...parseStatus(st),
      stash: stash.split('\n').filter(Boolean).length,
      ...(ct === undefined || ct === '' ? {} : { lastCommitAt: Number(ct) * 1000 }),
      lastCommitSubject: subj.join('\t'),
    };
  } catch (e) {
    return {
      name,
      path,
      error: gitErrorLine(errorMessage(e)),
    };
  }
};

const isRepo = async (dir: string): Promise<boolean> => {
  try {
    await stat(join(dir, '.git'));
    return true;
  } catch {
    return false;
  }
};

const SKIP_DIRS = new Set(['node_modules']);

export const findRepos = async (root: string, depth: number): Promise<string[]> => {
  if (!root) return [];
  const found: string[] = [];
  if (await isRepo(root)) found.push(root);
  const walk = async (dir: string, left: number): Promise<void> => {
    if (left <= 0) return;
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      if (!e.isDirectory() || SKIP_DIRS.has(e.name)) continue;
      const path = join(dir, e.name);
      if (await isRepo(path)) found.push(path);
      if (!e.name.startsWith('.')) await walk(path, left - 1);
    }
  };
  await walk(root, depth);
  return found.sort();
};

type Ws = { id: string; kind: string; name: string; path: string; branch: string | undefined };
type WsMatch = { ws: Ws; rel: string };

const listWorkspaces = async (orca: OrcaWorkerApi): Promise<Ws[]> =>
  (await orca.host.call('workspace.list', {})).workspaces.map((w) => ({
    id: w.id,
    kind: w.kind,
    name: w.name,
    path: w.path,
    branch: w.branch ?? undefined,
  }));

type TerminalRef = { readonly id: string };

/**
 * Folders of the active workspace's terminals, to tell same-named workspaces apart: the ids of
 * `readContext` are the same as in `orca terminal list`, which associates them with a `worktreePath`.
 * Empty list if the CLI is missing or fails (falls back to the declared ambiguity).
 */
const terminalPaths = async (terminals: TerminalRef[]): Promise<string[]> => {
  if (terminals.length === 0) return [];
  const bin = await orcaBin();
  if (bin === undefined) return [];
  try {
    const { stdout } = await run(bin, ['terminal', 'list', '--json'], {
      timeout: 10_000,
    });
    const parsed: unknown = JSON.parse(stdout);
    const result = isRecord(parsed) ? parsed.result : undefined;
    const all: unknown[] = isRecord(result) && Array.isArray(result.terminals) ? result.terminals : [];
    const ids = new Set(terminals.map((t) => t.id));
    return all.flatMap((t) => {
      if (!isRecord(t) || typeof t.handle !== 'string' || !ids.has(t.handle)) return [];
      return typeof t.worktreePath === 'string' && t.worktreePath ? [t.worktreePath] : [];
    });
  } catch {
    return [];
  }
};

/** Recognizes the active workspace (name + branch, then terminals for same-named ones). */
const pickActive = async (orca: OrcaWorkerApi): Promise<WsPick<Ws>> => {
  const ctx = await orca.host.call('workspace.readContext', {});
  const workspaces = await listWorkspaces(orca);
  if (!ctx) return { kind: 'none' };
  const pick = pickWorkspace(workspaces, ctx, []);
  return pick.kind === 'ambiguous' ? pickWorkspace(workspaces, ctx, await terminalPaths(ctx.terminals)) : pick;
};

const trustedRoots = async (orca: OrcaWorkerApi): Promise<string[]> => {
  const dirs = parseTrustedDirs(await orca.settings.get('trustedDirs'), delimiter, homedir());
  const out: string[] = [];
  for (const d of dirs) {
    const r = await realpath(d).catch(() => undefined);
    if (r !== undefined) out.push(r);
  }
  return out;
};

const gitDirs = async (repo: string): Promise<string[] | undefined> => {
  const dotgit = join(repo, '.git');
  const st = await stat(dotgit).catch(() => undefined);
  let gitDir: string;
  if (st?.isDirectory() === true) gitDir = dotgit;
  else if (st?.isFile() === true) {
    const target = parseGitFile(await readFile(dotgit, 'utf8'));
    if (target === undefined) return undefined;
    gitDir = resolve(repo, target);
  } else return undefined;
  gitDir = await realpath(gitDir);
  const dirs = [gitDir];
  const common = (await readFile(join(gitDir, 'commondir'), 'utf8').catch(() => '')).trim();
  if (common) dirs.push(await realpath(resolve(gitDir, common)));
  return dirs;
};

export type SkipFailure = Pick<SkippedRepo, 'reason' | 'detail'>;

export const vetRepo = async (
  path: string,
  trusted: string[],
  auto?: AutoTrust,
): Promise<Result<undefined, SkipFailure>> => {
  const skip = (reason: SkipReason, detail = ''): Result<never, SkipFailure> => err({ reason, detail });
  const real = await realpath(path).catch(() => undefined);
  if (real === undefined || !(insideAny(real, trusted) || autoTrusts(auto, real))) return skip('outside-trusted');
  const dirs = await gitDirs(path).catch(() => undefined);
  if (!dirs) return skip('bad-git');
  const outside = dirs.find((d) => !insideAny(d, trusted) && !(auto && isInside(d, auto.root)));
  if (outside !== undefined) return skip('gitdir-outside', outside);
  let cfg: string;
  try {
    cfg = await git(path, ['config', '--list', '--show-scope', '-z']);
  } catch (e) {
    return skip('config-error', gitErrorLine(errorMessage(e)));
  }
  const keys = riskyConfigKeys(parseConfigZ(cfg));
  return keys.length > 0 ? skip('risky-config', keys.join(', ')) : ok(undefined);
};

const vetAll = async (
  cands: Candidate[],
  trusted: string[],
  auto: AutoTrust | undefined,
): Promise<{ repos: Candidate[]; skipped: SkippedRepo[] }> => {
  const res = await Promise.all(cands.map(async (c) => ({ c, v: await vetRepo(c.path, trusted, auto) })));
  const repos: Candidate[] = [];
  const skipped: SkippedRepo[] = [];
  for (const { c, v } of res) {
    if (v.ok) repos.push(c);
    else skipped.push({ ...c, ...v.error });
  }
  return { repos, skipped };
};

export const worktreeCandidates = async (repo: string): Promise<Candidate[]> => {
  const out = await git(repo, ['worktree', 'list', '--porcelain', '-z']);
  const res: Candidate[] = [];
  for (const w of parseWorktreesZ(out)) {
    if (w.bare || w.prunable || !isAbsolute(w.path) || !(await isRepo(w.path))) continue;
    res.push({ name: basename(w.path), path: w.path });
  }
  return res;
};

export const repoLabel = (roots: string[], path: string): string => {
  for (const root of roots) {
    const rel = relative(root, path);
    if (rel && !rel.startsWith('..') && !isAbsolute(rel)) return rel;
  }
  return basename(path);
};

const isBare = async (repo: string): Promise<boolean> => {
  const out = await git(repo, ['rev-parse', '--is-bare-repository']).catch(() => '');
  return out.trim() === 'true';
};

type Trust = { readonly trusted: string[]; readonly auto?: AutoTrust | undefined };

export const collectRepos = async (
  root: string,
  depth: number,
  { trusted, auto }: Trust,
): Promise<{ repos: Candidate[]; skipped: SkippedRepo[] }> => {
  const found = await vetAll(
    (await findRepos(root, depth)).map((path) => ({ name: basename(path), path })),
    trusted,
    auto,
  );
  const seen = new Set<string>();
  const fresh = async (c: Candidate): Promise<boolean> => {
    const real = await realpath(c.path).catch(() => c.path);
    if (seen.has(real)) return false;
    seen.add(real);
    return true;
  };
  const repos: Candidate[] = [];
  for (const c of found.repos) if (!(await isBare(c.path)) && (await fresh(c))) repos.push(c);
  const extra: Candidate[] = [];
  for (const c of found.repos)
    for (const w of await worktreeCandidates(c.path).catch(() => [])) if (await fresh(w)) extra.push(w);
  const more = await vetAll(extra, trusted, auto);
  const roots = [root, await realpath(root).catch(() => root)];
  const label = <T extends Candidate>(c: T): T => ({ ...c, name: repoLabel(roots, c.path) });
  return {
    repos: [...repos, ...more.repos].map(label),
    skipped: [...found.skipped, ...more.skipped].map(label),
  };
};

export type Discovery = {
  root: string;
  source: string;
  workspacePath: string;
  blocked: '' | 'no-trusted-dirs' | 'root-untrusted';
  repos: Candidate[];
  skipped: SkippedRepo[];
};

const discover = async (orca: OrcaWorkerApi): Promise<Discovery> => {
  const trusted = await trustedRoots(orca);
  const autoDepth = parseAutoTrust(await orca.settings.get('autoTrustWorkspace'));
  const rootDir = await orca.settings.get('rootDir');
  let root = typeof rootDir === 'string' ? rootDir : '';
  let source = 'setting';
  let workspacePath = '';
  const depth = clampDepth(await orca.settings.get('scanDepth'));
  try {
    const pick = await pickActive(orca);
    if (pick.kind === 'found') workspacePath = pick.ws.path;
    if (pick.kind === 'ambiguous') source = 'ambiguous';
    else if (pick.kind === 'found' && (await findRepos(pick.ws.path, depth)).length > 0) {
      root = pick.ws.path;
      source = `workspace:${pick.ws.name}`;
    }
  } catch {
    // no context: use the setting
  }
  const none: Omit<Discovery, 'blocked'> = { root, source, workspacePath, repos: [], skipped: [] };
  const realRoot = root ? await realpath(root).catch(() => undefined) : undefined;
  const auto: AutoTrust | undefined =
    realRoot !== undefined && autoDepth !== undefined && source.startsWith('workspace:')
      ? { root: realRoot, depth: autoDepth }
      : undefined;
  if (trusted.length === 0 && !auto) return { ...none, blocked: 'no-trusted-dirs' };
  if (!root) return { ...none, blocked: '' };
  if (realRoot === undefined || !(auto || insideAny(realRoot, trusted))) return { ...none, blocked: 'root-untrusted' };
  return { root, source, workspacePath, blocked: '', ...(await collectRepos(root, depth, { trusted, auto })) };
};

export const trustTarget = async (path: unknown): Promise<string> => {
  if (typeof path !== 'string' || !isAbsolute(path) || /[\n:;]/.test(path.slice(2))) throw new Error('invalid path');
  const real = await realpath(path);
  if (!(await stat(real)).isDirectory()) throw new Error('not a folder');
  const home = await realpath(homedir()).catch(() => homedir());
  if (dirname(real) === real || real === home) throw new Error('folder too broad to trust');
  return real;
};

const diffArgs = (file: string, group: FileGroup): readonly string[] => {
  return coreDiffArgs(assertRel(file), group);
};

const ORCA_DIRS = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/Applications/Orca.app/Contents/Resources/bin'];

/** `orca` CLI: first the PATH folders, then the known install locations. Null if not found. */
const orcaBin = async (): Promise<string | undefined> => {
  const dirs = [...(process.env.PATH ?? '').split(delimiter).filter(Boolean), ...ORCA_DIRS];
  for (const d of dirs) {
    const b = join(d, process.platform === 'win32' ? 'orca.exe' : 'orca');
    try {
      await stat(b);
      return b;
    } catch {
      /* next */
    }
  }
  return undefined;
};

/** Orca's native diff (tab of the repo's workspace, brought to the front). Null if not available. */
const nativeDiff = async (repoPath: string, file: string, group: FileGroup): Promise<string | undefined> => {
  if (group === 'untracked' || file.startsWith('-')) return undefined;
  const bin = await orcaBin();
  if (bin === undefined) return undefined;
  const args = ['file', 'diff', '--path', file, '--worktree', `path:${repoPath}`, '--focus', '--json'];
  if (group === 'staged') args.push('--staged');
  try {
    const { stdout } = await run(bin, args, { timeout: 15_000 });
    const parsed: unknown = JSON.parse(stdout);
    return isRecord(parsed) && isRecord(parsed.result) && parsed.result.opened === true ? 'ok' : undefined;
  } catch {
    return undefined;
  }
};

/**
 * Like `git`, but tolerates the two cases where stdout is still valid: exit code 1
 * (`diff --no-index` exits 1 if it differs) and a full buffer (the caller truncates to MAX_DIFF).
 */
const gitDiff = async (cwd: string, args: readonly string[]): Promise<string> => {
  try {
    return await git(cwd, args);
  } catch (e) {
    const code = errorField(e, 'code');
    const stdout = errorText(e, 'stdout');
    const tolerated = code === 1 || code === 'ERR_CHILD_PROCESS_STDOUT_MAXBUFFER';
    if (tolerated && stdout !== undefined && stdout !== '') return stdout;
    throw e;
  }
};

const cappedDiff = async (cwd: string, args: readonly string[]): Promise<{ diff: string; truncated: boolean }> => {
  return capDiff(await gitDiff(cwd, ['-c', 'core.quotepath=false', ...args]));
};

const commitDiffArgs = (hash: string, file: string, origFile?: string): readonly string[] => {
  if (origFile !== undefined && origFile !== '' && origFile !== file) assertRel(origFile);
  assertRel(file);
  return coreCommitDiffArgs(assertHash(hash), file, origFile);
};

const LOG_LIMIT = 200;

const activate = (orca: OrcaWorkerApi): void => {
  // Known repos (children of the scanned folder): every handler rejects paths that are not part of them.
  const known = new Set<string>();
  const assertRepo = async (path: string): Promise<string> => {
    if (typeof path !== 'string' || !isAbsolute(path)) throw new Error('invalid repository');
    if (!known.has(path)) {
      const { repos } = await discover(orca);
      known.clear();
      for (const r of repos) known.add(r.path);
    }
    if (!known.has(path)) throw new Error('invalid repository');
    return path;
  };

  /** An untracked file must not leave the repo through a folder symlink. */
  const assertInside = async (repo: string, file: string): Promise<void> => {
    const [base, target] = await Promise.all([realpath(repo), realpath(join(repo, file))]);
    if (target !== base && !target.startsWith(base + sep)) throw new Error('path outside the repository');
  };

  orca.panels.handle('repo.fetch', async ({ path }): Promise<WriteOutcome> => {
    await assertRepo(path);
    try {
      await git(path, ['fetch', '--quiet', '--no-tags'], { timeout: 120_000, slot: fetchSlot, mode: 'write' });
    } catch (e) {
      return { ok: false, error: gitErrorLine(errorMessage(e)) };
    }
    void updateStatusBar();
    return { ok: true };
  });

  let lastScan: RepoStatus[] = [];
  const scanRepos = async (): Promise<Omit<Discovery, 'repos'> & { repos: RepoStatus[] }> => {
    const d = await discover(orca);
    known.clear();
    for (const r of d.repos) known.add(r.path);
    lastScan = await Promise.all(d.repos.map(repoStatus));
    return { ...d, repos: lastScan };
  };

  /** Status bar entry: counters of the repo group. Never fatal: the panel works without it. */
  const updateStatusBar = async (repos?: RepoStatus[]): Promise<void> => {
    try {
      const list = repos ?? (await scanRepos()).repos;
      const { text, tone } = statusBarState(summarize(list), t);
      await orca.host.call('statusBar.update', {
        id: 'summary',
        text,
        tone,
        tooltip: t('sbTip'),
      });
    } catch {
      // status bar not available (older Orca, plugin disabled): ignored
    }
  };

  orca.panels.handle('repos.list', async () => {
    const t0 = Date.now();
    const { root, source, workspacePath, blocked, repos, skipped } = await scanRepos();
    void updateStatusBar(repos);
    return { root, source, workspacePath, blocked, repos, skipped, tookMs: Date.now() - t0 };
  });

  // Periodic update (read-only: `git status`, no fetch) even with the panel closed.
  void updateStatusBar();
  setInterval(() => void updateStatusBar(), STATUS_BAR_POLL_MS);

  orca.panels.handle('repo.status', async ({ path }) => {
    await assertRepo(path);
    const status = await repoStatus({ name: lastScan.find((r) => r.path === path)?.name ?? basename(path), path });
    lastScan = lastScan.map((r) => (r.path === path ? status : r));
    void updateStatusBar(lastScan);
    return status;
  });

  orca.panels.handle('repo.files', async ({ path }) => {
    await assertRepo(path);
    const files = parseFiles(
      await git(path, [
        '-c',
        'core.quotepath=false',
        'status',
        '--porcelain=v2',
        '--untracked-files=all',
        '--ignore-submodules=all',
      ]),
    );
    // Cap: tens of thousands of lines would block the panel (e.g. node_modules not ignored).
    const order: Record<FileGroup, number> = {
      conflict: 0,
      staged: 1,
      unstaged: 2,
      untracked: 3,
    };
    const sorted = [...files].sort((x, y) => order[x.group] - order[y.group]);
    return { files: sorted.slice(0, MAX_FILES), total: sorted.length };
  });

  orca.panels.handle('repo.tree', async ({ path }) => {
    await assertRepo(path);
    const list = async (args: string[]): Promise<string[]> =>
      (await git(path, ['-c', 'core.quotepath=false', 'ls-files', '-z', ...args])).split('\0').filter(Boolean);
    const paths = await list(['--cached', '--others', '--exclude-standard', '--deduplicate']);
    const untracked = await list(['--others', '--exclude-standard', '--directory']);
    const dirs = emptyDirs(untracked, paths);
    return { paths: paths.slice(0, MAX_TREE), dirs: dirs.slice(0, MAX_TREE), total: paths.length };
  });

  /** The repo's Orca workspace, brought to the front (editor.open alone opens the tab in the background). */
  const showWorkspace = async (path: string): Promise<WsMatch | undefined> => {
    const m = await findWorkspace(path);
    if (m) await orca.host.call('workspace.open', { workspaceId: m.ws.id });
    return m;
  };

  /**
   * Workspace in which to open the repo's file: first the active one if it contains the repo (no
   * workspace switch: the user stays where they are), otherwise the one with the same path or the deepest
   * one that contains it.
   */
  const findWorkspace = async (path: string): Promise<WsMatch | undefined> => {
    const active = await pickActive(orca).catch(() => undefined);
    if (active?.kind === 'found') {
      const r = relative(active.ws.path, path);
      if (!r.startsWith('..') && !isAbsolute(r)) return { ws: active.ws, rel: r };
    }
    const workspaces = await listWorkspaces(orca);
    let best: WsMatch | undefined;
    for (const ws of workspaces) {
      const r = relative(ws.path, path);
      if (r.startsWith('..') || isAbsolute(r)) continue;
      if (!best || r.length < best.rel.length) best = { ws, rel: r };
    }
    return best;
  };

  /** `editor.open` wants paths relative to the workspace: prepends the repo's subfolder. */
  const inWorkspace = (m: WsMatch, file: string): string => (m.rel ? `${m.rel}/${file}` : file);

  orca.panels.handle('file.open', async ({ repoPath, file }): Promise<OpenOutcome> => {
    await assertRepo(repoPath);
    assertRel(file);
    const m = await showWorkspace(repoPath);
    if (!m) return { opened: false, reason: 'no-workspace' };
    await orca.host.call('editor.open', {
      workspaceId: m.ws.id,
      path: inWorkspace(m, file),
    });
    return { opened: true };
  });

  orca.panels.handle('file.reveal', async ({ repoPath, file }): Promise<OpenOutcome> => {
    await assertRepo(repoPath);
    assertRel(file);
    const m = await showWorkspace(repoPath);
    if (!m) return { opened: false, reason: 'no-workspace' };
    if (orca.host.has('commands.run')) {
      await orca.host.call('commands.run', { action: 'sidebar.explorer.toggle' });
    }
    await orca.host.call('editor.open', {
      workspaceId: m.ws.id,
      path: inWorkspace(m, file),
    });
    return { opened: true };
  });

  const agentTargets = async (): Promise<{ agents: AgentTarget[]; chats: number }> => {
    const { agents } = await orca.host.call('agents.list', {});
    return {
      agents: agents.flatMap((a) =>
        a.terminalId !== null && a.terminalId !== ''
          ? [
              {
                terminalId: a.terminalId,
                ...(a.title === null ? {} : { title: a.title }),
                ...(a.agent === null ? {} : { agent: a.agent }),
                state: a.state,
              },
            ]
          : [],
      ),
      chats: agents.filter((a) => a.terminalId === null || a.terminalId === '').length,
    };
  };

  orca.panels.handle('agents.targets', agentTargets);

  orca.panels.handle('file.sendToAgent', async ({ repoPath, file, terminalId }) => {
    await assertRepo(repoPath);
    assertRel(file);
    if (!(await agentTargets()).agents.some((a) => a.terminalId === terminalId)) throw new Error('agent not found');
    const active = await pickActive(orca).catch(() => undefined);
    const { accepted } = await orca.host.call('terminal.sendText', {
      terminalId,
      text: `${agentRef(active?.kind === 'found' ? active.ws.path : '', join(repoPath, file))} `,
    });
    return { accepted };
  });

  orca.panels.handle('file.diff', async ({ path, file, group }) => {
    await assertRepo(path);
    if (group === 'untracked') await assertInside(path, file);
    return cappedDiff(path, diffArgs(file, group));
  });

  /**
   * Orca titles the tab with the file name: `<file-name>.gitdiff`, so the tab says which file is
   * being viewed. The same file name in the repo reuses (and updates) the tab; different files open different tabs.
   */
  const previewName = (file: string): string => `${basename(file)}.gitdiff`;
  const PREVIEW_DIR = '.repo-deck';
  const MAX_PREVIEWS = 20;

  /** Adds `pattern` to `.git/info/exclude` (local only, never versioned) if missing. */
  const excludeFromGit = async (gitDir: string, pattern: string): Promise<void> => {
    const file = join(gitDir, 'info', 'exclude');
    const current = await readFile(file, 'utf8').catch(() => '');
    if (current.split('\n').includes(pattern)) return;
    await mkdir(join(gitDir, 'info'), { recursive: true });
    await appendFile(file, `${current && !current.endsWith('\n') ? '\n' : ''}${pattern}\n`);
  };

  /** Keeps the latest `MAX_PREVIEWS` `.gitdiff` files (by modification date) and removes the others. */
  const pruneOldPreviews = async (dir: string): Promise<void> => {
    const found: { path: string; mtime: number }[] = [];
    for (const f of await readdir(dir)) {
      if (!f.endsWith('.gitdiff')) continue;
      const st = await lstat(join(dir, f)).catch(() => undefined);
      if (st?.isFile() === true) found.push({ path: join(dir, f), mtime: st.mtimeMs });
    }
    found.sort((a, b) => b.mtime - a.mtime);
    for (const old of found.slice(MAX_PREVIEWS)) await rm(old.path, { force: true });
  };

  /** Writes the diff to the preview file and opens it in the center tab of the repo's workspace. */
  const showPreview = async (
    path: string,
    m: WsMatch,
    payload: Omit<DiffPayload, 'layout' | 'splitMinWidth'>,
  ): Promise<OpenOutcome> => {
    const gitDir = (await git(path, ['rev-parse', '--path-format=absolute', '--git-common-dir'])).trim();
    // Outside `.git`: Orca's watcher ignores that folder, so a tab that is already open
    // would not see the rewrites. The folder is excluded from git via `.git/info/exclude`.
    const dir = join(path, PREVIEW_DIR);
    await excludeFromGit(gitDir, `/${PREVIEW_DIR}/`);
    // Untrusted repo: `.repo-deck` versioned as a symlink would point outside the repo.
    const dirStat = await lstat(dir).catch(() => undefined);
    if (dirStat && (dirStat.isSymbolicLink() || !dirStat.isDirectory()))
      return { opened: false, reason: 'preview-dir-unsafe' };
    if (!dirStat) await mkdir(dir, { recursive: true });
    // Temporary files left by a failed rename (antivirus on Windows, full disk): after 1 h they are removed.
    for (const f of await readdir(dir)) {
      if (!f.includes('.gitdiff.') || !f.endsWith('.tmp')) continue;
      const st = await lstat(join(dir, f)).catch(() => undefined);
      if (st && Date.now() - st.mtimeMs > 3_600_000) await rm(join(dir, f), { force: true });
    }
    const name = previewName(payload.file);
    const file = join(dir, name);
    const fileStat = await lstat(file).catch(() => undefined);
    if (fileStat && !fileStat.isFile()) return { opened: false, reason: 'preview-dir-unsafe' };
    const layout = parseLayout(await orca.settings.get('diffLayout'));
    const splitMinWidth = parseSplitMinWidth(await orca.settings.get('diffSplitMinWidth'));
    // Temporary file + rename: replaces the entry instead of following a possible symlink.
    const tmp = join(dir, `${name}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`);
    try {
      await writeFile(tmp, JSON.stringify({ ...payload, layout, splitMinWidth }), { flag: 'wx' });
      await rename(tmp, file);
    } catch (e) {
      await rm(tmp, { force: true });
      throw e;
    }
    await pruneOldPreviews(dir).catch(() => undefined); // never fatal: the diff is already written
    await orca.host.call('workspace.open', { workspaceId: m.ws.id });
    await orca.host.call('editor.open', {
      workspaceId: m.ws.id,
      path: inWorkspace(m, `${PREVIEW_DIR}/${name}`),
    });
    return { opened: true };
  };

  orca.panels.handle('file.diff.open', async ({ path, file, group, engine, hash, origFile }): Promise<OpenOutcome> => {
    await assertRepo(path);
    assertRel(file);
    const ws = await findWorkspace(path);
    if (!ws) return { opened: false, reason: 'no-workspace' };
    if (hash !== undefined && hash !== '') {
      const { diff, truncated } = await cappedDiff(path, commitDiffArgs(hash, file, origFile));
      return showPreview(path, ws, { title: hash.slice(0, 10), file, diff, truncated });
    }
    if (engine === 'native' && (await nativeDiff(path, file, group)) === 'ok') return { opened: true };
    if (group === 'untracked') await assertInside(path, file);
    const { diff, truncated } = await cappedDiff(path, diffArgs(file, group));
    return showPreview(path, ws, { title: group, file, diff, truncated });
  });

  orca.panels.handle('trust.add', async ({ path }): Promise<WriteOutcome> => {
    try {
      const dir = await trustTarget(path);
      if (!insideAny(dir, await trustedRoots(orca))) {
        const dirs = await orca.settings.get('trustedDirs');
        const raw = typeof dirs === 'string' ? dirs : '';
        await orca.settings.set('trustedDirs', appendTrustedDir(raw, dir, delimiter));
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, error: errorMessage(e) };
    }
  });

  orca.panels.handle('file.stage', async ({ path, files, op }): Promise<WriteOutcome> => {
    await assertRepo(path);
    const args = stageArgs(op, files);
    if (op === 'stage')
      await Promise.all(
        files.map((f) =>
          assertInside(path, f).catch((e: { code?: string }) => {
            if (e.code !== 'ENOENT') throw e;
          }),
        ),
      );
    try {
      await git(path, args, { mode: 'write' });
    } catch (e) {
      return { ok: false, error: gitErrorLine(errorMessage(e)) };
    }
    return { ok: true };
  });

  orca.panels.handle('file.discard', async ({ path, files, group }): Promise<WriteOutcome> => {
    await assertRepo(path);
    const args = discardArgs(group, files);
    if (group === 'untracked') await Promise.all(files.map((f) => assertInside(path, dirname(f))));
    try {
      await git(path, args, { mode: 'write' });
    } catch (e) {
      return { ok: false, error: gitErrorLine(errorMessage(e)) };
    }
    return { ok: true };
  });

  orca.panels.handle('file.create', async ({ path, file, kind }): Promise<WriteOutcome> => {
    await assertRepo(path);
    const target = newEntryPath('', assertRel(file));
    if (!target.ok) throw new Error('invalid path');
    const parts = target.value.split('/');
    const existing = async (n: number): Promise<number> =>
      n > 0 && !(await lstat(join(path, ...parts.slice(0, n))).catch(() => undefined)) ? existing(n - 1) : n;
    await assertInside(path, parts.slice(0, await existing(parts.length - 1)).join('/') || '.');
    const full = join(path, target.value);
    try {
      await mkdir(dirname(full), { recursive: true });
      if (kind === 'dir') await mkdir(full);
      else await writeFile(full, '', { flag: 'wx' });
    } catch (e) {
      if (errorField(e, 'code') === 'EEXIST') return { ok: false, error: t('createExists', { path: target.value }) };
      return { ok: false, error: errorMessage(e) };
    }
    return { ok: true };
  });

  orca.panels.handle('file.trash', async ({ path, file }): Promise<WriteOutcome> => {
    await assertRepo(path);
    const target = newEntryPath('', assertRel(file));
    if (!target.ok) throw new Error('invalid path');
    const parent = dirname(target.value);
    await assertInside(path, parent);
    const full = join(await realpath(join(path, parent)), basename(target.value));
    if (!(await lstat(full).catch(() => undefined)))
      return { ok: false, error: t('trashMissing', { path: target.value }) };
    try {
      await system.trash(full);
    } catch (e) {
      return { ok: false, error: errorField(e, 'code') === 'ENOENT' ? t('trashUnavailable') : errorMessage(e) };
    }
    return { ok: true };
  });

  orca.panels.handle('repo.commit', async ({ path, message }): Promise<WriteOutcome> => {
    await assertRepo(path);
    const text = message.trim();
    if (!text) return { ok: false, error: t('commitEmpty') };
    try {
      await git(path, ['commit', `--message=${text}`], { timeout: 120_000, mode: 'write' });
    } catch (e) {
      return {
        ok: false,
        error: gitErrorLine(nonEmpty(errorText(e, 'stderr')) ?? nonEmpty(errorText(e, 'stdout')) ?? errorMessage(e)),
      };
    }
    return { ok: true };
  });

  orca.panels.handle('repo.branches', async ({ path }) => {
    await assertRepo(path);
    const fmt =
      '%(refname)%09%(refname:short)%09%(upstream:short)%09%(upstream:track)%09%(committerdate:unix)%09%(HEAD)%09%(symref)';
    const out = await git(path, [
      'for-each-ref',
      `--format=${fmt}`,
      '--sort=-committerdate',
      'refs/heads',
      'refs/remotes',
    ]);
    return { branches: parseBranches(out) };
  });

  orca.panels.handle('repo.switch', async ({ path, branch, remote }) => {
    // Never --force/--discard-changes: if the working tree conflicts, git refuses and we report it.
    await assertRepo(path);
    // The full ref: a local branch with the same name would make the short one ambiguous.
    const args = remote ? ['switch', '--track', '--', REMOTE_REFS + branch] : ['switch', '--', branch];
    try {
      await git(path, args, { mode: 'write' });
      return {
        ok: true,
        message: t('switchedTo', {
          name: remote ? branch.replace(/^[^/]+\//, '') : branch,
        }),
      };
    } catch (e) {
      return {
        ok: false,
        message: (nonEmpty(errorText(e, 'stderr')) ?? nonEmpty(errorText(e, 'message')) ?? t('switchFailed')).trim(),
      };
    }
  });

  orca.panels.handle('file.log', async ({ path, file }) => {
    await assertRepo(path);
    assertRel(file);
    const out = await git(
      path,
      [
        '-c',
        'core.quotepath=false',
        'log',
        '--follow',
        '--name-only',
        `-n${LOG_LIMIT + 1}`,
        '--format=%x01%h%x09%an%x09%ct%x09%s',
        '--',
        file,
      ],
      { timeout: 60_000 },
    );
    const all = parseFileLog(out);
    return { commits: all.slice(0, LOG_LIMIT), truncated: all.length > LOG_LIMIT };
  });

  orca.panels.handle('repo.graph', async ({ path, limit: rawLimit, remotes, branch }) => {
    await assertRepo(path);
    const limit = clampLimit(rawLimit, GRAPH_MAX);
    const names = (await git(path, ['remote']).catch(() => '')).split('\n').filter(Boolean);
    // `HEAD` after the refs to include a detached HEAD too; without a filter: all branches and tags.
    // `--end-of-options`: a branch name starting with `-` never becomes an option.
    const scope =
      branch !== undefined && branch !== ''
        ? ['--end-of-options', branch]
        : ['--branches', '--tags', ...(remotes ? ['--remotes'] : []), 'HEAD'];
    const head = await git(path, ['rev-parse', 'HEAD']).catch(() => '');
    // Repo with no history: `log HEAD` would give a raw error.
    if (!head.trim()) return { commits: [], hasMore: false };
    const out = await git(
      path,
      ['log', '--topo-order', `-n${limit + 1}`, '--format=%x01%H%x09%P%x09%an%x09%ct%x09%D%x09%s', ...scope, '--'],
      { timeout: 60_000 },
    );
    const all = parseGraphLog(out, names);
    return {
      commits: all.slice(0, limit),
      head: head.trim(),
      hasMore: all.length > limit && limit < GRAPH_MAX,
    };
  });

  orca.panels.handle('commit.detail', async ({ path, hash }) => {
    await assertRepo(path);
    assertHash(hash);
    // -m --first-parent: for a merge shows the differences against the first parent.
    const show = [
      '-c',
      'core.quotepath=false',
      'show',
      '--no-ext-diff',
      '--no-textconv',
      '--ignore-submodules=all',
      '-m',
      '--first-parent',
      '-M',
    ];
    const out = await git(path, [...show, '--name-status', '--format=%x01%B%x01', hash, '--']);
    const [, body = '', files = ''] = out.split('\x01');
    return { body: body.trim(), files: parseNameStatus(files) };
  });

  orca.panels.handle('commit.diff', async ({ path, hash, file, origFile }) => {
    await assertRepo(path);
    return cappedDiff(path, commitDiffArgs(hash, file, origFile));
  });

  orca.panels.handle('repo.open', async ({ path }): Promise<OpenOutcome> => {
    await assertRepo(path);
    return (await showWorkspace(path)) ? { opened: true } : { opened: false, reason: 'no-workspace' };
  });
};

export default activate;
