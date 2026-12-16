import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import type { OrcaWorkerApi } from 'orca/worker';

import type { RepoStatus, SkippedRepo } from '../protocol/protocol';

import { clampDepth } from '../core/git/args';
import { gitErrorLine, parseStatus } from '../core/git/parse';
import { matchingRevocation, parseRevocations, type Revocation } from '../core/git/revocation';
import {
  type AutoTrust,
  insideAny,
  isInside,
  isRepoDir,
  isTrustedDir,
  locationFailure,
  parseAutoTrust,
  parseConfigZ,
  parseGitFile,
  parseTrustedDirs,
  parseWorktreesZ,
  riskyConfigKeys,
  type SkipFailure,
  type Trust,
  trustsPath,
} from '../core/git/safety';
import type { RepoDir } from '../core/git/types';
import { worktreeRole } from '../core/git/worktree';
import { err, ok, type Result } from '../core/result';
import { errorMessage } from '../core/unknown';

import { git, readConfig } from './git';
import { fsIO } from './operations';
import { pickActive } from './workspace';

export type Candidate = { name: string; path: string };

/** A candidate that passed `vetRepo`. */
export type Repo = { name: string; path: RepoDir };

export const repoStatus = async ({ name, path }: Repo): Promise<RepoStatus> => {
  try {
    const [st, stash, log, worktrees, real] = await Promise.all([
      git(path, ['status', '--porcelain=v2', '--branch', '--ignore-submodules=all']),
      git(path, ['stash', 'list']),
      git(path, ['log', '-1', '--format=%ct%x09%s']).catch(() => ''),
      git(path, ['worktree', 'list', '--porcelain', '-z']).catch(() => ''),
      fsIO(() => realpath(path)).catch(() => path),
    ]);
    const [ct, ...subj] = log.trim().split('\t');
    return {
      name,
      path,
      ...parseStatus(st),
      stash: stash.split('\n').filter(Boolean).length,
      ...(ct === undefined || ct === '' ? {} : { lastCommitAt: Number(ct) * 1000 }),
      lastCommitSubject: subj.join('\t'),
      linkedWorktree: worktreeRole(parseWorktreesZ(worktrees), real) === 'linked',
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
    await fsIO(() => stat(join(dir, '.git')));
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
    const entries = await fsIO(() => readdir(dir, { withFileTypes: true })).catch(() => []);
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

export const trustedRoots = async (orca: OrcaWorkerApi): Promise<string[]> => {
  const dirs = parseTrustedDirs(await orca.settings.get('trustedDirs'), delimiter, homedir());
  const out: string[] = [];
  for (const d of dirs) {
    const r = await fsIO(() => realpath(d)).catch(() => undefined);
    if (r !== undefined) out.push(r);
  }
  return out;
};

export const gitDirs = async (repo: string): Promise<string[] | undefined> => {
  const dotgit = join(repo, '.git');
  const st = await fsIO(() => stat(dotgit)).catch(() => undefined);
  let gitDir: string;
  if (st?.isDirectory() === true) gitDir = dotgit;
  else if (st?.isFile() === true) {
    const target = parseGitFile(await fsIO(() => readFile(dotgit, 'utf8')));
    if (target === undefined) return undefined;
    gitDir = resolve(repo, target);
  } else return undefined;
  gitDir = await fsIO(() => realpath(gitDir));
  const dirs = [gitDir];
  const common = (await fsIO(() => readFile(join(gitDir, 'commondir'), 'utf8')).catch(() => '')).trim();
  if (common) dirs.push(await fsIO(() => realpath(resolve(gitDir, common))));
  return dirs;
};

export type VetPolicy = {
  readonly auto?: AutoTrust | undefined;
  readonly revocations?: readonly Revocation[] | undefined;
};

export const readRevocations = async (orca: OrcaWorkerApi): Promise<readonly Revocation[]> => {
  const raw = await orca.settings.get('revokedTrust');
  if (raw === undefined || raw === '') return [];
  if (typeof raw !== 'string') throw new Error('invalid revoked trust setting');
  const value: unknown = JSON.parse(raw);
  const rules = parseRevocations(value);
  if (!Array.isArray(value) || rules.length !== value.length) throw new Error('invalid revoked trust setting');
  return rules;
};

export const revocationFor = async (path: string, rules: readonly Revocation[]): Promise<Revocation | undefined> => {
  const real = await fsIO(() => realpath(path)).catch(() => path);
  const direct = matchingRevocation(rules, real);
  if (direct || !rules.some((r) => r.scope === 'repository')) return direct;
  const dirs = await gitDirs(path).catch(() => undefined);
  return matchingRevocation(rules, real, dirs?.at(-1));
};

export const vetRepo = async (
  path: string,
  trusted: readonly string[],
  { auto, revocations = [] }: VetPolicy = {},
): Promise<Result<RepoDir, SkipFailure>> => {
  const trust = { trusted, auto };
  const real = await fsIO(() => realpath(path)).catch(() => undefined);
  const direct = real === undefined ? undefined : matchingRevocation(revocations, real);
  if (direct) return err({ reason: 'trust-revoked', detail: direct.path, revocation: direct });
  // `.git` is not read for a folder outside the trust.
  const gitDirsRead = trustsPath(real, trust) ? await gitDirs(path).catch(() => undefined) : undefined;
  const revoked = real === undefined ? undefined : matchingRevocation(revocations, real, gitDirsRead?.at(-1));
  if (revoked) return err({ reason: 'trust-revoked', detail: revoked.path, revocation: revoked });
  const location = { real, gitDirs: gitDirsRead };
  if (!isTrustedDir(path, location, trust)) return err(locationFailure(location, trust));
  let cfg: string;
  try {
    cfg = await readConfig(path);
  } catch (e) {
    return err({ reason: 'config-error', detail: gitErrorLine(errorMessage(e)) });
  }
  const entries = parseConfigZ(cfg);
  if (isRepoDir(path, entries)) return ok(path);
  return err({ reason: 'risky-config', detail: riskyConfigKeys(entries).join(', ') });
};

const vetAll = async (
  cands: Candidate[],
  trusted: string[],
  policy: VetPolicy,
): Promise<{ repos: Repo[]; skipped: SkippedRepo[] }> => {
  const res = await Promise.all(cands.map(async (c) => ({ c, v: await vetRepo(c.path, trusted, policy) })));
  const repos: Repo[] = [];
  const skipped: SkippedRepo[] = [];
  for (const { c, v } of res) {
    if (v.ok) repos.push({ ...c, path: v.value });
    else skipped.push({ ...c, ...v.error });
  }
  return { repos, skipped };
};

export const worktreeCandidates = async (repo: RepoDir, immediate = false): Promise<Candidate[]> => {
  const out = await git(
    repo,
    ['worktree', 'list', '--porcelain', '-z'],
    immediate ? { slot: async (job) => job() } : {},
  );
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

const isBare = async (repo: RepoDir): Promise<boolean> => {
  const out = await git(repo, ['rev-parse', '--is-bare-repository']).catch(() => '');
  return out.trim() === 'true';
};

type CollectTrust = Trust & VetPolicy & { readonly trusted: string[] };

export const collectRepos = async (
  root: string,
  depth: number,
  { trusted, auto, revocations }: CollectTrust,
): Promise<{ repos: Repo[]; skipped: SkippedRepo[] }> => {
  const found = await vetAll(
    [
      ...new Set([
        ...(await findRepos(root, depth)),
        ...(revocations ?? [])
          .filter((r) => isInside(r.path, root) || r.worktrees?.some((p) => isInside(p, root)) === true)
          .flatMap((r) => r.worktrees ?? []),
      ]),
    ].map((path) => ({ name: basename(path), path })),
    trusted,
    { auto, revocations },
  );
  const seen = new Set<string>();
  const fresh = async (c: Candidate): Promise<boolean> => {
    const real = await fsIO(() => realpath(c.path)).catch(() => c.path);
    if (seen.has(real)) return false;
    seen.add(real);
    return true;
  };
  for (const c of found.skipped) await fresh(c);
  const repos: Repo[] = [];
  for (const c of found.repos) if (!(await isBare(c.path)) && (await fresh(c))) repos.push(c);
  const extra: Candidate[] = [];
  for (const c of found.repos)
    for (const w of await worktreeCandidates(c.path).catch(() => [])) if (await fresh(w)) extra.push(w);
  const more = await vetAll(extra, trusted, { auto, revocations });
  const roots = [root, await fsIO(() => realpath(root)).catch(() => root)];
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
  workspaceId?: string;
  blocked: '' | 'no-trusted-dirs' | 'root-untrusted';
  repos: Repo[];
  skipped: SkippedRepo[];
};

export const discover = async (orca: OrcaWorkerApi): Promise<Discovery> => {
  const revocations = await readRevocations(orca);
  const trusted = await trustedRoots(orca);
  const autoDepth = parseAutoTrust(await orca.settings.get('autoTrustWorkspace'));
  const rootDir = await orca.settings.get('rootDir');
  let root = typeof rootDir === 'string' ? rootDir : '';
  let source = 'setting';
  let workspacePath = '';
  let workspaceId: string | undefined;
  const depth = clampDepth(await orca.settings.get('scanDepth'));
  try {
    const pick = await pickActive(orca);
    if (pick.kind === 'found') {
      workspacePath = pick.ws.path;
      workspaceId = pick.ws.id;
    }
    if (pick.kind === 'ambiguous') source = 'ambiguous';
    else if (pick.kind === 'found' && (await findRepos(pick.ws.path, depth)).length > 0) {
      root = pick.ws.path;
      source = `workspace:${pick.ws.name}`;
    }
  } catch {
    // no context: use the setting
  }
  const active = { workspacePath, ...(workspaceId === undefined ? {} : { workspaceId }) };
  const none: Omit<Discovery, 'blocked'> = { root, source, ...active, repos: [], skipped: [] };
  const realRoot = root ? await fsIO(() => realpath(root)).catch(() => undefined) : undefined;
  const auto: AutoTrust | undefined =
    realRoot !== undefined && autoDepth !== undefined && source.startsWith('workspace:')
      ? { root: realRoot, depth: autoDepth }
      : undefined;
  if (trusted.length === 0 && !auto) return { ...none, blocked: 'no-trusted-dirs' };
  if (!root) return { ...none, blocked: '' };
  if (realRoot === undefined || !(auto || insideAny(realRoot, trusted))) return { ...none, blocked: 'root-untrusted' };
  return {
    root,
    source,
    ...active,
    blocked: '',
    ...(await collectRepos(root, depth, { trusted, auto, revocations })),
  };
};

export const trustTarget = async (path: unknown): Promise<string> => {
  if (typeof path !== 'string' || !isAbsolute(path) || /[\n:;]/.test(path.slice(2))) throw new Error('invalid path');
  const real = await fsIO(() => realpath(path));
  if (!(await fsIO(() => stat(real))).isDirectory()) throw new Error('not a folder');
  const home = await fsIO(() => realpath(homedir())).catch(() => homedir());
  if (dirname(real) === real || real === home) throw new Error('folder too broad to trust');
  return real;
};
