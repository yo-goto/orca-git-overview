import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import type { OrcaWorkerApi } from 'orca/worker';

import type { RepoStatus, SkippedRepo, SkipReason } from '../protocol/protocol';

import { clampDepth } from '../core/git/args';
import { gitErrorLine, parseStatus } from '../core/git/parse';
import {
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
import { err, ok, type Result } from '../core/result';
import { errorMessage } from '../core/unknown';

import { git } from './git';
import { pickActive } from './workspace';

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

export const trustedRoots = async (orca: OrcaWorkerApi): Promise<string[]> => {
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

export const discover = async (orca: OrcaWorkerApi): Promise<Discovery> => {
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
