import { execFile } from 'node:child_process';
import { appendFile, lstat, mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import type { OrcaWorkerApi } from 'orca/worker';
import { parseLayout, parseSplitMinWidth, type DiffPayload } from '../core/diff/diff';
import { agentRef } from '../core/repo/explorer';
import { emptyDirs } from '../core/repo/filetree';
import { unquoteC } from '../core/git/quote';
import { createLimiter } from './limiter';
import { newEntryPath } from '../core/repo/newentry';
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
import { errorField, errorMessage, errorText, isRecord } from '../core/unknown';
import { makeT, resolveLang, type Translate } from '../core/i18n/i18n';
import { statusBarState, summarize } from '../core/repo/summary';
import { pickWorkspace, type WsPick } from '../core/repo/workspace';
import type {
  AgentTarget,
  Branch,
  ChangedFile,
  FileCommit,
  FileEntry,
  FileGroup,
  GraphCommit,
  GraphRef,
  OpenFailure,
  RepoStatus,
  SkippedRepo,
  SkipReason,
} from '../protocol/protocol';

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
const MAX_FILES = 2000;
const MAX_TREE = 5000;
const GRAPH_MAX = 2000;
/** Code separate: un fetch lento su ssh non deve far aspettare lo stato dei repo. */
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

/**
 * Esegue git su un repo che può non essere fidato: niente fsmonitor (comando arbitrario da
 * `.git/config`), niente lock opzionali dell'indice (il polling non deve bloccare l'utente).
 */
async function git(
  cwd: string,
  args: string[],
  timeout = 15_000,
  slot = readSlot,
  mode: 'read' | 'write' = 'read',
): Promise<string> {
  try {
    const base = ['-c', 'core.fsmonitor=false', '-c', 'color.ui=never'];
    const { stdout } = await slot(() =>
      // color.ui=never: con `always` nel config dell'utente i diff arriverebbero con codici ANSI.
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
    // ENOENT anche se manca la cartella (cwd): solo `path === 'git'` indica l'eseguibile assente.
    if (errorField(e, 'code') === 'ENOENT' && errorField(e, 'path') === 'git') throw new Error('git not found in PATH');
    throw e;
  }
}

const HASH_RE = /^[0-9a-f]{4,64}$/i;

export function assertHash(hash: string): string {
  if (typeof hash !== 'string' || !HASH_RE.test(hash)) throw new Error('invalid commit hash');
  return hash;
}

/** Percorso relativo al repo: niente assoluti, NUL o segmenti `..`. */
export function assertRel(file: string): string {
  if (
    typeof file !== 'string' ||
    !file ||
    file.includes('\0') ||
    isAbsolute(file) ||
    file.split(/[\\/]/).includes('..')
  ) {
    throw new Error('invalid path');
  }
  return file;
}

export function stageArgs(op: string, files: readonly string[]): string[] {
  if (!Array.isArray(files) || files.length === 0 || files.length > MAX_FILES) throw new Error('invalid path');
  const list = files.map(assertRel);
  const cmd = op === 'stage' ? ['add'] : op === 'unstage' ? ['reset', '-q'] : null;
  if (!cmd) throw new Error('invalid operation');
  return ['--literal-pathspecs', ...cmd, '--', ...list];
}

export function discardArgs(group: string, files: readonly string[]): string[] {
  const cmd = group === 'unstaged' ? ['restore', '--worktree'] : group === 'untracked' ? ['clean', '-f', '-q'] : null;
  if (!cmd) throw new Error('invalid operation');
  if (!Array.isArray(files) || files.length === 0 || files.length > MAX_FILES) throw new Error('invalid path');
  return ['--literal-pathspecs', ...cmd, '--', ...files.map(assertRel)];
}

export function clampLimit(limit: unknown, max = 5000): number {
  const n = Number(limit);
  return Number.isInteger(n) ? Math.min(Math.max(n, 1), max) : 300;
}

export function parseStatus(
  out: string,
): Omit<RepoStatus, 'name' | 'path' | 'stash' | 'lastCommitAt' | 'lastCommitSubject'> {
  const r = {
    branch: '',
    detached: false,
    upstream: null as string | null,
    ahead: 0,
    behind: 0,
    staged: 0,
    unstaged: 0,
    untracked: 0,
    conflicts: 0,
  };
  for (const line of out.split('\n')) {
    if (line.startsWith('# branch.head ')) {
      const h = line.slice(14);
      r.detached = h === '(detached)';
      r.branch = h;
    } else if (line.startsWith('# branch.upstream ')) r.upstream = line.slice(18);
    else if (line.startsWith('# branch.ab ')) {
      const m = /\+(\d+) -(\d+)/.exec(line);
      if (m) {
        r.ahead = Number(m[1]);
        r.behind = Number(m[2]);
      }
    } else if (line.startsWith('1 ') || line.startsWith('2 ')) {
      if (line[2] !== '.') r.staged++;
      if (line[3] !== '.') r.unstaged++;
    } else if (line.startsWith('u ')) r.conflicts++;
    else if (line.startsWith('? ')) r.untracked++;
  }
  return r;
}

export type Candidate = { name: string; path: string };

export async function repoStatus({ name, path }: Candidate): Promise<RepoStatus> {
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
      lastCommitAt: ct ? Number(ct) * 1000 : null,
      lastCommitSubject: subj.join('\t'),
    };
  } catch (e) {
    return {
      name,
      path,
      branch: '',
      detached: false,
      upstream: null,
      ahead: 0,
      behind: 0,
      staged: 0,
      unstaged: 0,
      untracked: 0,
      conflicts: 0,
      stash: 0,
      lastCommitAt: null,
      lastCommitSubject: '',
      error: gitErrorLine(errorMessage(e)),
    };
  }
}

async function isRepo(dir: string): Promise<boolean> {
  try {
    await stat(join(dir, '.git'));
    return true;
  } catch {
    return false;
  }
}

const SKIP_DIRS = new Set(['node_modules']);

export function clampDepth(value: unknown): number {
  const n = value == null || value === '' ? NaN : Number(value);
  return Number.isInteger(n) ? Math.min(Math.max(n, 0), 6) : 3;
}

export async function findRepos(root: string, depth: number): Promise<string[]> {
  if (!root) return [];
  const found: string[] = [];
  if (await isRepo(root)) found.push(root);
  async function walk(dir: string, left: number): Promise<void> {
    if (left <= 0) return;
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      if (!e.isDirectory() || SKIP_DIRS.has(e.name)) continue;
      const path = join(dir, e.name);
      if (await isRepo(path)) found.push(path);
      if (!e.name.startsWith('.')) await walk(path, left - 1);
    }
  }
  await walk(root, depth);
  return found.sort();
}

type Ws = { id: string; kind: string; name: string; path: string; branch: string | null };
type WsMatch = { ws: Ws; rel: string };

/**
 * Cartelle dei terminali del workspace attivo, per distinguere workspace omonimi: gli id di
 * `readContext` sono gli stessi di `orca terminal list`, che li associa a un `worktreePath`.
 * Lista vuota se la CLI non c'è o fallisce (si ricade sull'ambiguità dichiarata).
 */
async function terminalPaths(terminals: { id: string }[]): Promise<string[]> {
  if (terminals.length === 0) return [];
  const bin = await orcaBin();
  if (!bin) return [];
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
}

/** Riconosce il workspace attivo (nome + branch, poi terminali per gli omonimi). */
async function pickActive(orca: OrcaWorkerApi): Promise<WsPick<Ws>> {
  const ctx = (await orca.host.call('workspace.readContext', {})) as {
    workspaceId?: string;
    displayName: string;
    branch: string;
    terminals: { id: string }[];
  } | null;
  const { workspaces } = (await orca.host.call('workspace.list', {})) as {
    workspaces: Ws[];
  };
  if (!ctx) return { kind: 'none' };
  const pick = pickWorkspace(workspaces, ctx, []);
  return pick.kind === 'ambiguous' ? pickWorkspace(workspaces, ctx, await terminalPaths(ctx.terminals)) : pick;
}

async function trustedRoots(orca: OrcaWorkerApi): Promise<string[]> {
  const dirs = parseTrustedDirs(await orca.settings.get('trustedDirs'), delimiter, homedir());
  const out: string[] = [];
  for (const d of dirs) {
    const r = await realpath(d).catch(() => null);
    if (r) out.push(r);
  }
  return out;
}

async function gitDirs(repo: string): Promise<string[] | null> {
  const dotgit = join(repo, '.git');
  const st = await stat(dotgit).catch(() => null);
  let gitDir: string;
  if (st?.isDirectory()) gitDir = dotgit;
  else if (st?.isFile()) {
    const target = parseGitFile(await readFile(dotgit, 'utf8'));
    if (!target) return null;
    gitDir = resolve(repo, target);
  } else return null;
  gitDir = await realpath(gitDir);
  const dirs = [gitDir];
  const common = (await readFile(join(gitDir, 'commondir'), 'utf8').catch(() => '')).trim();
  if (common) dirs.push(await realpath(resolve(gitDir, common)));
  return dirs;
}

// oxfmt-ignore
export type Vet =
  | { ok: true }
  | { ok: false; reason: SkipReason; detail: string };

export async function vetRepo(path: string, trusted: string[], auto: AutoTrust | null = null): Promise<Vet> {
  const skip = (reason: SkipReason, detail = ''): Vet => ({ ok: false, reason, detail });
  const real = await realpath(path).catch(() => null);
  if (!real || !(insideAny(real, trusted) || autoTrusts(auto, real))) return skip('outside-trusted');
  const dirs = await gitDirs(path).catch(() => null);
  if (!dirs) return skip('bad-git');
  const outside = dirs.find((d) => !insideAny(d, trusted) && !(auto && isInside(d, auto.root)));
  if (outside) return skip('gitdir-outside', outside);
  let cfg: string;
  try {
    cfg = await git(path, ['config', '--list', '--show-scope', '-z']);
  } catch (e) {
    return skip('config-error', gitErrorLine(errorMessage(e)));
  }
  const keys = riskyConfigKeys(parseConfigZ(cfg));
  return keys.length > 0 ? skip('risky-config', keys.join(', ')) : { ok: true };
}

async function vetAll(
  cands: Candidate[],
  trusted: string[],
  auto: AutoTrust | null,
): Promise<{ repos: Candidate[]; skipped: SkippedRepo[] }> {
  const res = await Promise.all(cands.map(async (c) => ({ c, v: await vetRepo(c.path, trusted, auto) })));
  const repos: Candidate[] = [];
  const skipped: SkippedRepo[] = [];
  for (const { c, v } of res) {
    if (v.ok) repos.push(c);
    else skipped.push({ ...c, reason: v.reason, detail: v.detail });
  }
  return { repos, skipped };
}

export async function worktreeCandidates(repo: string): Promise<Candidate[]> {
  const out = await git(repo, ['worktree', 'list', '--porcelain', '-z']);
  const res: Candidate[] = [];
  for (const w of parseWorktreesZ(out)) {
    if (w.bare || w.prunable || !isAbsolute(w.path) || !(await isRepo(w.path))) continue;
    res.push({ name: basename(w.path), path: w.path });
  }
  return res;
}

export function repoLabel(roots: string[], path: string): string {
  for (const root of roots) {
    const rel = relative(root, path);
    if (rel && !rel.startsWith('..') && !isAbsolute(rel)) return rel;
  }
  return basename(path);
}

async function isBare(repo: string): Promise<boolean> {
  const out = await git(repo, ['rev-parse', '--is-bare-repository']).catch(() => '');
  return out.trim() === 'true';
}

export async function collectRepos(
  root: string,
  depth: number,
  trusted: string[],
  auto: AutoTrust | null = null,
): Promise<{ repos: Candidate[]; skipped: SkippedRepo[] }> {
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
}

export type Discovery = {
  root: string;
  source: string;
  workspacePath: string;
  blocked: '' | 'no-trusted-dirs' | 'root-untrusted';
  repos: Candidate[];
  skipped: SkippedRepo[];
};

async function discover(orca: OrcaWorkerApi): Promise<Discovery> {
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
    // niente contesto: si usa il setting
  }
  const none: Omit<Discovery, 'blocked'> = { root, source, workspacePath, repos: [], skipped: [] };
  const realRoot = root ? await realpath(root).catch(() => null) : null;
  const auto: AutoTrust | null =
    realRoot && autoDepth !== null && source.startsWith('workspace:') ? { root: realRoot, depth: autoDepth } : null;
  if (trusted.length === 0 && !auto) return { ...none, blocked: 'no-trusted-dirs' };
  if (!root) return { ...none, blocked: '' };
  if (!realRoot || !(auto || insideAny(realRoot, trusted))) return { ...none, blocked: 'root-untrusted' };
  return { root, source, workspacePath, blocked: '', ...(await collectRepos(root, depth, trusted, auto)) };
}

export async function trustTarget(path: unknown): Promise<string> {
  if (typeof path !== 'string' || !isAbsolute(path) || /[\n:;]/.test(path.slice(2))) throw new Error('invalid path');
  const real = await realpath(path);
  if (!(await stat(real)).isDirectory()) throw new Error('not a folder');
  const home = await realpath(homedir()).catch(() => homedir());
  if (dirname(real) === real || real === home) throw new Error('folder too broad to trust');
  return real;
}

/** Riga utile di un errore di git: la prima `fatal:`/`error:` (senza prefisso), altrimenti l'ultima non vuota. */
export function gitErrorLine(message: string): string {
  const lines = message
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const hit = lines.find((l) => /^(fatal|error):/i.test(l));
  return (hit ? hit.replace(/^(fatal|error):\s*/i, '') : lines.at(-1)) ?? '';
}

export function parseFiles(out: string): ChangedFile[] {
  const files: ChangedFile[] = [];
  for (const line of out.split('\n')) {
    const t = line[0];
    if (t === '1' || t === '2') {
      const xy = line.slice(2, 4);
      const rest = line
        .split(' ')
        .slice(t === '1' ? 8 : 9)
        .join(' ');
      const [rawPath = '', rawOrig] = rest.split('\t');
      const path = unquoteC(rawPath);
      const orig = rawOrig ? unquoteC(rawOrig) : '';
      // Niente chiavi undefined: l'host rifiuta valori non JSON.
      const origPath = orig ? { origPath: orig } : {};
      if (xy.charAt(0) !== '.')
        files.push({
          path,
          ...origPath,
          code: xy.charAt(0),
          group: 'staged',
        });
      if (xy.charAt(1) !== '.')
        files.push({
          path,
          ...origPath,
          code: xy.charAt(1),
          group: 'unstaged',
        });
    } else if (t === 'u') {
      files.push({
        path: unquoteC(line.split(' ').slice(10).join(' ')),
        code: 'U',
        group: 'conflict',
      });
    } else if (t === '?') {
      files.push({
        path: unquoteC(line.slice(2)),
        code: '?',
        group: 'untracked',
      });
    }
  }
  return files;
}

const MAX_DIFF = 400_000;

/** Argomenti git per il diff di un file con contesto completo, secondo il gruppo. */
function diffArgs(file: string, group: FileGroup): string[] {
  assertRel(file);
  switch (group) {
    case 'staged':
      return ['diff', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all', '--cached', '-U1000000', '--', file];
    case 'untracked':
    case 'conflict':
      return ['diff', '--no-ext-diff', '--no-textconv', '--no-index', '-U1000000', '--', '/dev/null', file];
    case 'unstaged':
      return ['diff', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all', '-U1000000', '--', file];
  }
}

const ORCA_DIRS = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/Applications/Orca.app/Contents/Resources/bin'];

/** CLI `orca`: prima le cartelle del PATH, poi quelle di installazione note. Null se non si trova. */
async function orcaBin(): Promise<string | null> {
  const dirs = [...(process.env.PATH ?? '').split(delimiter).filter(Boolean), ...ORCA_DIRS];
  for (const d of dirs) {
    const b = join(d, process.platform === 'win32' ? 'orca.exe' : 'orca');
    try {
      await stat(b);
      return b;
    } catch {
      /* prossimo */
    }
  }
  return null;
}

/** Diff nativo di Orca (tab del workspace del repo, portato in primo piano). Null se non disponibile. */
async function nativeDiff(repoPath: string, file: string, group: FileGroup): Promise<string | null> {
  if (group === 'untracked' || file.startsWith('-')) return null;
  const bin = await orcaBin();
  if (!bin) return null;
  const args = ['file', 'diff', '--path', file, '--worktree', `path:${repoPath}`, '--focus', '--json'];
  if (group === 'staged') args.push('--staged');
  try {
    const { stdout } = await run(bin, args, { timeout: 15_000 });
    return JSON.parse(stdout).result?.opened === true ? 'ok' : null;
  } catch {
    return null;
  }
}

/**
 * Come `git`, ma tollera i due casi in cui lo stdout è comunque valido: exit code 1
 * (`diff --no-index` esce 1 se differisce) e buffer pieno (il chiamante tronca a MAX_DIFF).
 */
async function gitDiff(cwd: string, args: string[]): Promise<string> {
  try {
    return await git(cwd, args);
  } catch (e) {
    const code = errorField(e, 'code');
    const stdout = errorText(e, 'stdout');
    const tolerated = code === 1 || code === 'ERR_CHILD_PROCESS_STDOUT_MAXBUFFER';
    if (tolerated && stdout) return stdout;
    throw e;
  }
}

async function cappedDiff(cwd: string, args: string[]): Promise<{ diff: string; truncated: boolean }> {
  return capDiff(await gitDiff(cwd, ['-c', 'core.quotepath=false', ...args]));
}

/** Tronca il diff a MAX_DIFF caratteri e segnala se è successo. */
export function capDiff(full: string): { diff: string; truncated: boolean } {
  const truncated = full.length > MAX_DIFF;
  return { diff: truncated ? full.slice(0, MAX_DIFF) : full, truncated };
}

/** Argomenti git per il diff di un file dentro un commit (merge: rispetto al primo genitore). */
function commitDiffArgs(hash: string, file: string, origFile?: string): string[] {
  const paths = origFile && origFile !== file ? [assertRel(origFile), assertRel(file)] : [assertRel(file)];
  return [
    'show',
    '--no-ext-diff',
    '--no-textconv',
    '--ignore-submodules=all',
    '-m',
    '--first-parent',
    '--format=',
    '-M',
    '-U1000000',
    assertHash(hash),
    '--',
    ...paths,
  ];
}

export function parseBranches(out: string): Branch[] {
  const res: Branch[] = [];
  for (const line of out.split('\n').filter(Boolean)) {
    const [ref = '', name = '', upstream, track, ct, head] = line.split('\t');
    if (ref.endsWith('/HEAD')) continue;
    res.push({
      name,
      remote: ref.startsWith('refs/remotes/'),
      current: head === '*',
      upstream: upstream || null,
      track: track || '',
      at: ct ? Number(ct) * 1000 : null,
    });
  }
  return res;
}

const LOG_LIMIT = 200;

/** Output di `git log --follow --name-only` con record separati da \x01. */
export function parseFileLog(out: string): FileCommit[] {
  const res: FileCommit[] = [];
  for (const rec of out.split('\x01').filter((r) => r.trim())) {
    const [head = '', ...files] = rec.split('\n');
    const [hash, author = '', ct, ...subj] = head.split('\t');
    const path = files.find((f) => f.trim());
    if (!hash || !path) continue;
    res.push({ hash, author, at: Number(ct) * 1000, subject: subj.join('\t'), path });
  }
  return res;
}

/** Decorazioni di `%D` ("HEAD -> develop, origin/develop, tag: v1") in riferimenti tipizzati. */
export function parseRefs(decor: string, remotes: string[]): GraphRef[] {
  const refs: GraphRef[] = [];
  for (const raw of decor.split(', ').filter(Boolean)) {
    let name = raw;
    let current = false;
    if (name === 'HEAD') continue;
    if (name.startsWith('HEAD -> ')) {
      name = name.slice(8);
      current = true;
    }
    if (name.startsWith('tag: ')) refs.push({ name: name.slice(5), kind: 'tag' });
    else if (name.endsWith('/HEAD')) continue;
    else if (remotes.some((r) => name.startsWith(`${r}/`))) refs.push({ name, kind: 'remote' });
    else refs.push({ name, kind: 'head', ...(current ? { current } : {}) });
  }
  return refs;
}

export function parseGraphLog(out: string, remotes: string[]): GraphCommit[] {
  const res: GraphCommit[] = [];
  for (const rec of out.split('\x01').filter((r) => r.trim())) {
    const [hash, parents, author = '', ct, decor, ...subj] = rec.replace(/\n$/, '').split('\t');
    if (!hash) continue;
    res.push({
      hash,
      author,
      at: Number(ct) * 1000,
      subject: subj.join('\t'),
      parents: parents ? parents.split(' ') : [],
      refs: parseRefs(decor ?? '', remotes),
    });
  }
  return res;
}

/** Output di `git show --name-status` (R/C con due percorsi) in file di un commit. */
export function parseNameStatus(out: string): FileEntry[] {
  const files: FileEntry[] = [];
  for (const line of out.split('\n').filter(Boolean)) {
    const [st, ra, rb] = line.split('\t');
    if (!st || !ra) continue;
    const a = unquoteC(ra);
    const b = rb ? unquoteC(rb) : '';
    const base = { code: st.charAt(0) };
    files.push(b ? { path: b, origPath: a, ...base } : { path: a, ...base });
  }
  return files;
}

export default function activate(orca: OrcaWorkerApi): void {
  /** Traduttore nella lingua scelta nel setting `language` (auto = lingua del sistema). */
  const translator = async (): Promise<Translate> =>
    makeT(resolveLang(await orca.settings.get('language'), Intl.DateTimeFormat().resolvedOptions().locale));

  // Repo noti (figli della cartella scansionata): ogni handler rifiuta path che non ne fanno parte.
  const known = new Set<string>();
  async function assertRepo(path: string): Promise<string> {
    if (typeof path !== 'string' || !isAbsolute(path)) throw new Error('invalid repository');
    if (!known.has(path)) {
      const { repos } = await discover(orca);
      known.clear();
      for (const r of repos) known.add(r.path);
    }
    if (!known.has(path)) throw new Error('invalid repository');
    return path;
  }

  /** Un file non tracciato non deve uscire dal repo tramite symlink di cartella. */
  async function assertInside(repo: string, file: string): Promise<void> {
    const [base, target] = await Promise.all([realpath(repo), realpath(join(repo, file))]);
    if (target !== base && !target.startsWith(base + sep)) throw new Error('path outside the repository');
  }

  orca.panels.handle('repo.fetch', async ({ path }) => {
    await assertRepo(path);
    try {
      await git(path, ['fetch', '--quiet', '--no-tags'], 120_000, fetchSlot, 'write');
    } catch (e) {
      return { error: gitErrorLine(errorMessage(e)) };
    }
    void updateStatusBar();
    return {};
  });

  async function scanRepos(): Promise<Omit<Discovery, 'repos'> & { repos: RepoStatus[] }> {
    const d = await discover(orca);
    known.clear();
    for (const r of d.repos) known.add(r.path);
    return { ...d, repos: await Promise.all(d.repos.map(repoStatus)) };
  }

  /** Voce della status bar: contatori del gruppo di repo. Mai fatale: il pannello funziona anche senza. */
  async function updateStatusBar(repos?: RepoStatus[]): Promise<void> {
    try {
      const list = repos ?? (await scanRepos()).repos;
      const { text, tone } = statusBarState(summarize(list), await translator());
      await orca.host.call('statusBar.update', {
        id: 'summary',
        text,
        tone,
        tooltip: (await translator())('sbTip'),
      });
    } catch {
      // status bar non disponibile (Orca più vecchio, plugin disabilitato): si ignora
    }
  }

  orca.panels.handle('repos.list', async () => {
    const t0 = Date.now();
    const { root, source, workspacePath, blocked, repos, skipped } = await scanRepos();
    void updateStatusBar(repos);
    return { root, source, workspacePath, blocked, repos, skipped, tookMs: Date.now() - t0 };
  });

  // Aggiornamento periodico (solo lettura: `git status`, nessun fetch) anche a pannello chiuso.
  void updateStatusBar();
  setInterval(() => void updateStatusBar(), STATUS_BAR_POLL_MS);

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
    // Tetto: decine di migliaia di righe bloccherebbero il pannello (es. node_modules non ignorata).
    const order: Record<FileGroup, number> = {
      conflict: 0,
      staged: 1,
      unstaged: 2,
      untracked: 3,
    };
    files.sort((x, y) => order[x.group] - order[y.group]);
    return { files: files.slice(0, MAX_FILES), total: files.length };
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

  /** Workspace Orca del repo, portato in primo piano (editor.open da solo apre il tab in background). */
  async function showWorkspace(path: string): Promise<WsMatch | null> {
    const m = await findWorkspace(path);
    if (m) await orca.host.call('workspace.open', { workspaceId: m.ws.id });
    return m;
  }

  /**
   * Workspace in cui aprire il file del repo: prima quello attivo se contiene il repo (nessun
   * cambio di workspace: l'utente resta dov'è), altrimenti quello con lo stesso path o il più
   * profondo che lo contiene.
   */
  async function findWorkspace(path: string): Promise<WsMatch | null> {
    const active = await pickActive(orca).catch(() => null);
    if (active?.kind === 'found') {
      const r = relative(active.ws.path, path);
      if (!r.startsWith('..') && !isAbsolute(r)) return { ws: active.ws, rel: r };
    }
    const { workspaces } = (await orca.host.call('workspace.list', {})) as {
      workspaces: Ws[];
    };
    let best: WsMatch | null = null;
    for (const ws of workspaces) {
      const r = relative(ws.path, path);
      if (r.startsWith('..') || isAbsolute(r)) continue;
      if (!best || r.length < best.rel.length) best = { ws, rel: r };
    }
    return best;
  }

  /** `editor.open` vuole percorsi relativi al workspace: antepone la sottocartella del repo. */
  const inWorkspace = (m: WsMatch, file: string): string => (m.rel ? `${m.rel}/${file}` : file);

  orca.panels.handle('file.open', async ({ repoPath, file }) => {
    await assertRepo(repoPath);
    assertRel(file);
    const m = await showWorkspace(repoPath);
    if (!m) return { opened: false };
    await orca.host.call('editor.open', {
      workspaceId: m.ws.id,
      path: inWorkspace(m, file),
    });
    return { opened: true };
  });

  orca.panels.handle('file.reveal', async ({ repoPath, file }) => {
    await assertRepo(repoPath);
    assertRel(file);
    const m = await showWorkspace(repoPath);
    if (!m) return { opened: false };
    if (orca.host.has('commands.run')) {
      await orca.host.call('commands.run', { action: 'sidebar.explorer.toggle' });
    }
    await orca.host.call('editor.open', {
      workspaceId: m.ws.id,
      path: inWorkspace(m, file),
    });
    return { opened: true };
  });

  async function agentTargets(): Promise<{ agents: AgentTarget[]; chats: number }> {
    const { agents } = (await orca.host.call('agents.list', {})) as {
      agents: { terminalId: string | null; title: string | null; agent: string | null; state: string }[];
    };
    return {
      agents: agents.flatMap((a) =>
        a.terminalId ? [{ terminalId: a.terminalId, title: a.title, agent: a.agent, state: a.state }] : [],
      ),
      chats: agents.filter((a) => !a.terminalId).length,
    };
  }

  orca.panels.handle('agents.targets', agentTargets);

  orca.panels.handle('file.sendToAgent', async ({ repoPath, file, terminalId }) => {
    await assertRepo(repoPath);
    assertRel(file);
    if (!(await agentTargets()).agents.some((a) => a.terminalId === terminalId)) throw new Error('agent not found');
    const active = await pickActive(orca).catch(() => null);
    const { accepted } = (await orca.host.call('terminal.sendText', {
      terminalId,
      text: `${agentRef(active?.kind === 'found' ? active.ws.path : '', join(repoPath, file))} `,
    })) as { accepted: boolean };
    return { accepted };
  });

  orca.panels.handle('file.diff', async ({ path, file, group }) => {
    await assertRepo(path);
    if (group === 'untracked') await assertInside(path, file);
    return cappedDiff(path, diffArgs(file, group));
  });

  /**
   * Orca titola il tab col nome del file: `<nome-file>.gitdiff`, così il tab dice quale file si
   * guarda. Lo stesso nome file nel repo riusa (e aggiorna) il tab; file diversi aprono tab diversi.
   */
  const previewName = (file: string): string => `${basename(file)}.gitdiff`;
  const PREVIEW_DIR = '.orca-overview';
  const MAX_PREVIEWS = 20;

  /** Aggiunge `pattern` a `.git/info/exclude` (solo locale, mai versionato) se manca. */
  async function excludeFromGit(gitDir: string, pattern: string): Promise<void> {
    const file = join(gitDir, 'info', 'exclude');
    const current = await readFile(file, 'utf8').catch(() => '');
    if (current.split('\n').includes(pattern)) return;
    await mkdir(join(gitDir, 'info'), { recursive: true });
    await appendFile(file, `${current && !current.endsWith('\n') ? '\n' : ''}${pattern}\n`);
  }

  /** Tiene gli ultimi `MAX_PREVIEWS` file `.gitdiff` (per data di modifica) e rimuove gli altri. */
  async function pruneOldPreviews(dir: string): Promise<void> {
    const found: { path: string; mtime: number }[] = [];
    for (const f of await readdir(dir)) {
      if (!f.endsWith('.gitdiff')) continue;
      const st = await lstat(join(dir, f)).catch(() => null);
      if (st?.isFile()) found.push({ path: join(dir, f), mtime: st.mtimeMs });
    }
    found.sort((a, b) => b.mtime - a.mtime);
    for (const old of found.slice(MAX_PREVIEWS)) await rm(old.path, { force: true });
  }

  /** Scrive il diff nel file di anteprima e lo apre nel tab centrale del workspace del repo. */
  async function showPreview(
    path: string,
    m: WsMatch,
    payload: Omit<DiffPayload, 'lang' | 'layout' | 'splitMinWidth'>,
  ): Promise<{ opened: boolean; reason?: OpenFailure }> {
    const gitDir = (await git(path, ['rev-parse', '--path-format=absolute', '--git-common-dir'])).trim();
    // Fuori da `.git`: il watcher di Orca ignora quella cartella, quindi un tab già aperto
    // non vedrebbe le riscritture. La cartella è esclusa da git via `.git/info/exclude`.
    const dir = join(path, PREVIEW_DIR);
    await excludeFromGit(gitDir, `/${PREVIEW_DIR}/`);
    // Repo non fidato: `.orca-overview` versionata come symlink punterebbe fuori dal repo.
    const dirStat = await lstat(dir).catch(() => null);
    if (dirStat && (dirStat.isSymbolicLink() || !dirStat.isDirectory()))
      return { opened: false, reason: 'preview-dir-unsafe' };
    if (!dirStat) await mkdir(dir, { recursive: true });
    // Temporanei lasciati da un rename fallito (antivirus su Windows, disco pieno): oltre 1 h si tolgono.
    for (const f of await readdir(dir)) {
      if (!f.includes('.gitdiff.') || !f.endsWith('.tmp')) continue;
      const st = await lstat(join(dir, f)).catch(() => null);
      if (st && Date.now() - st.mtimeMs > 3_600_000) await rm(join(dir, f), { force: true });
    }
    const name = previewName(payload.file);
    const file = join(dir, name);
    const fileStat = await lstat(file).catch(() => null);
    if (fileStat && !fileStat.isFile()) return { opened: false, reason: 'preview-dir-unsafe' };
    // L'editor isolato non legge i setting: la lingua viaggia nel file.
    const lang = resolveLang(await orca.settings.get('language'), Intl.DateTimeFormat().resolvedOptions().locale);
    const layout = parseLayout(await orca.settings.get('diffLayout'));
    const splitMinWidth = parseSplitMinWidth(await orca.settings.get('diffSplitMinWidth'));
    // File temporaneo + rename: sostituisce la voce invece di seguire un eventuale symlink.
    const tmp = join(dir, `${name}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`);
    try {
      await writeFile(tmp, JSON.stringify({ ...payload, lang, layout, splitMinWidth }), { flag: 'wx' });
      await rename(tmp, file);
    } catch (e) {
      await rm(tmp, { force: true });
      throw e;
    }
    await pruneOldPreviews(dir).catch(() => undefined); // mai fatale: il diff è già scritto
    await orca.host.call('workspace.open', { workspaceId: m.ws.id });
    await orca.host.call('editor.open', {
      workspaceId: m.ws.id,
      path: inWorkspace(m, `${PREVIEW_DIR}/${name}`),
    });
    return { opened: true };
  }

  orca.panels.handle('file.diff.open', async ({ path, file, group, engine, hash, origFile }) => {
    await assertRepo(path);
    assertRel(file);
    const ws = await findWorkspace(path);
    if (!ws) return { opened: false, reason: 'no-workspace' as const };
    if (hash) {
      const { diff, truncated } = await cappedDiff(path, commitDiffArgs(hash, file, origFile));
      return showPreview(path, ws, { title: hash.slice(0, 10), file, diff, truncated });
    }
    if (engine === 'native' && (await nativeDiff(path, file, group)) === 'ok') return { opened: true };
    if (group === 'untracked') await assertInside(path, file);
    const { diff, truncated } = await cappedDiff(path, diffArgs(file, group));
    return showPreview(path, ws, { title: group, file, diff, truncated });
  });

  orca.panels.handle('trust.add', async ({ path }) => {
    try {
      const dir = await trustTarget(path);
      if (!insideAny(dir, await trustedRoots(orca))) {
        const dirs = await orca.settings.get('trustedDirs');
        const raw = typeof dirs === 'string' ? dirs : '';
        await orca.settings.set('trustedDirs', appendTrustedDir(raw, dir, delimiter));
      }
      return {};
    } catch (e) {
      return { error: errorMessage(e) };
    }
  });

  orca.panels.handle('file.stage', async ({ path, files, op }) => {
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
      await git(path, args, 15_000, readSlot, 'write');
    } catch (e) {
      return { error: gitErrorLine(errorMessage(e)) };
    }
    void updateStatusBar();
    return {};
  });

  orca.panels.handle('file.discard', async ({ path, files, group }) => {
    await assertRepo(path);
    const args = discardArgs(group, files);
    if (group === 'untracked') await Promise.all(files.map((f) => assertInside(path, dirname(f))));
    try {
      await git(path, args, 15_000, readSlot, 'write');
    } catch (e) {
      return { error: gitErrorLine(errorMessage(e)) };
    }
    void updateStatusBar();
    return {};
  });

  orca.panels.handle('file.create', async ({ path, file, kind }) => {
    await assertRepo(path);
    const target = newEntryPath('', assertRel(file));
    if (!target.ok) throw new Error('invalid path');
    const parts = target.path.split('/');
    const existing = async (n: number): Promise<number> =>
      n > 0 && !(await lstat(join(path, ...parts.slice(0, n))).catch(() => null)) ? existing(n - 1) : n;
    await assertInside(path, parts.slice(0, await existing(parts.length - 1)).join('/') || '.');
    const full = join(path, target.path);
    try {
      await mkdir(dirname(full), { recursive: true });
      if (kind === 'dir') await mkdir(full);
      else await writeFile(full, '', { flag: 'wx' });
    } catch (e) {
      if (errorField(e, 'code') === 'EEXIST')
        return { error: (await translator())('createExists', { path: target.path }) };
      return { error: errorMessage(e) };
    }
    return {};
  });

  orca.panels.handle('file.trash', async ({ path, file }) => {
    await assertRepo(path);
    const target = newEntryPath('', assertRel(file));
    if (!target.ok) throw new Error('invalid path');
    const parent = dirname(target.path);
    await assertInside(path, parent);
    const full = join(await realpath(join(path, parent)), basename(target.path));
    const t = await translator();
    if (!(await lstat(full).catch(() => null))) return { error: t('trashMissing', { path: target.path }) };
    try {
      await system.trash(full);
    } catch (e) {
      return { error: errorField(e, 'code') === 'ENOENT' ? t('trashUnavailable') : errorMessage(e) };
    }
    return {};
  });

  orca.panels.handle('repo.commit', async ({ path, message }) => {
    await assertRepo(path);
    const text = message.trim();
    if (!text) return { error: (await translator())('commitEmpty') };
    try {
      await git(path, ['commit', `--message=${text}`], 120_000, readSlot, 'write');
    } catch (e) {
      return { error: gitErrorLine(errorText(e, 'stderr') || errorText(e, 'stdout') || errorMessage(e)) };
    }
    void updateStatusBar();
    return {};
  });

  orca.panels.handle('repo.branches', async ({ path }) => {
    await assertRepo(path);
    const fmt =
      '%(refname)%09%(refname:short)%09%(upstream:short)%09%(upstream:track)%09%(committerdate:unix)%09%(HEAD)';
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
    // Mai --force/--discard-changes: se l'albero di lavoro confligge, git rifiuta e lo riportiamo.
    await assertRepo(path);
    const args = remote ? ['switch', '--track', '--', branch] : ['switch', '--', branch];
    try {
      await git(path, args, 15_000, readSlot, 'write');
      return {
        ok: true,
        message: (await translator())('switchedTo', {
          name: remote ? branch.replace(/^[^/]+\//, '') : branch,
        }),
      };
    } catch (e) {
      return {
        ok: false,
        message: (errorText(e, 'stderr') || errorText(e, 'message') || (await translator())('switchFailed')).trim(),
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
      60_000,
    );
    const all = parseFileLog(out);
    return { commits: all.slice(0, LOG_LIMIT), truncated: all.length > LOG_LIMIT };
  });

  orca.panels.handle('repo.graph', async ({ path, limit: rawLimit, remotes, branch }) => {
    await assertRepo(path);
    const limit = clampLimit(rawLimit, GRAPH_MAX);
    const names = (await git(path, ['remote']).catch(() => '')).split('\n').filter(Boolean);
    // `HEAD` dopo le ref per includere anche un HEAD staccato; senza filtro: tutti i branch e i tag.
    // `--end-of-options`: un nome di branch che inizia con `-` non diventa mai un'opzione.
    const scope = branch
      ? ['--end-of-options', branch]
      : ['--branches', '--tags', ...(remotes ? ['--remotes'] : []), 'HEAD'];
    const head = await git(path, ['rev-parse', 'HEAD']).catch(() => '');
    // Repo senza storia: `log HEAD` darebbe un errore grezzo.
    if (!head.trim()) return { commits: [], head: null, hasMore: false };
    const out = await git(
      path,
      ['log', '--topo-order', `-n${limit + 1}`, '--format=%x01%H%x09%P%x09%an%x09%ct%x09%D%x09%s', ...scope, '--'],
      60_000,
    );
    const all = parseGraphLog(out, names);
    return {
      commits: all.slice(0, limit),
      head: head.trim() || null,
      hasMore: all.length > limit && limit < GRAPH_MAX,
    };
  });

  orca.panels.handle('commit.detail', async ({ path, hash }) => {
    await assertRepo(path);
    assertHash(hash);
    // -m --first-parent: per un merge mostra le differenze rispetto al primo genitore.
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

  orca.panels.handle('repo.open', async ({ path }) => {
    await assertRepo(path);
    return { opened: (await showWorkspace(path)) !== null };
  });
}
