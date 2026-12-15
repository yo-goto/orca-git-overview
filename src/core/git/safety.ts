import type { SkippedRepo } from '../../protocol/protocol';

import type { RepoDir, TrustedDir } from './types';

export const isInside = (child: string, parent: string): boolean => {
  const p = parent.replace(/[\\/]+$/, '');
  if (p === '') return child.startsWith('/');
  return child === p || child.startsWith(p + '/') || child.startsWith(p + '\\');
};

export const insideAny = (child: string, parents: readonly string[]): boolean =>
  parents.some((p) => isInside(child, p));

export const parseTrustedDirs = (raw: unknown, delimiter: string, home: string): readonly string[] => {
  if (typeof raw !== 'string') return [];
  return raw
    .split('\n')
    .flatMap((l) => l.split(delimiter))
    .map((part) => part.trim())
    .map((p) => (p === '~' || p.startsWith('~/') ? home + p.slice(1) : p))
    .filter((p) => p.startsWith('/') || /^[A-Za-z]:[\\/]/.test(p));
};

export type AutoTrust = {
  readonly root: string;
  readonly depth: number;
};

export const parseAutoTrust = (raw: unknown): number | undefined => {
  if (raw === 'off') return undefined;
  return raw === 'children' ? 1 : 0;
};

export const autoTrusts = (auto: AutoTrust | undefined, path: string): boolean => {
  if (!auto) return false;
  const root = auto.root.replace(/[\\/]+$/, '');
  if (path === root) return true;
  if (auto.depth < 1 || !isInside(path, root)) return false;
  const rest = path.slice(root.length + 1);
  return rest !== '' && !/[\\/]/.test(rest);
};

export const appendTrustedDir = (raw: string, dir: string, delimiter: string): string => {
  const parts = raw
    .split('\n')
    .flatMap((l) => l.split(delimiter))
    .map((p) => p.trim())
    .filter(Boolean);
  return [...parts, dir].join('\n');
};

export type Trust = { readonly trusted: readonly string[]; readonly auto?: AutoTrust | undefined };

/** What the shell read about a repo folder. `gitDirs` is missing when `.git` could not be followed. */
export type Location = { readonly real: string | undefined; readonly gitDirs: readonly string[] | undefined };

export type SkipFailure = Pick<SkippedRepo, 'reason' | 'detail' | 'revocation'>;

export const trustsPath = (real: string | undefined, { trusted, auto }: Trust): boolean =>
  real !== undefined && (insideAny(real, trusted) || autoTrusts(auto, real));

const outsideGitDir = (dirs: readonly string[], { trusted, auto }: Trust): string | undefined =>
  dirs.find((d) => !insideAny(d, trusted) && !(auto && isInside(d, auto.root)));

export const isTrustedDir = (path: string, { real, gitDirs }: Location, trust: Trust): path is TrustedDir =>
  trustsPath(real, trust) && gitDirs !== undefined && outsideGitDir(gitDirs, trust) === undefined;

/** Why `isTrustedDir` refused. */
export const locationFailure = ({ real, gitDirs }: Location, trust: Trust): SkipFailure => {
  if (!trustsPath(real, trust)) return { reason: 'outside-trusted', detail: '' };
  if (!gitDirs) return { reason: 'bad-git', detail: '' };
  return { reason: 'gitdir-outside', detail: outsideGitDir(gitDirs, trust) ?? '' };
};

export type ConfigEntry = {
  readonly scope: string;
  readonly key: string;
  readonly value: string | undefined;
};

export const parseConfigZ = (out: string): readonly ConfigEntry[] => {
  const tok = out.split('\0');
  return Array.from({ length: Math.floor(tok.length / 2) }, (_, k) => {
    const scope = tok[2 * k] ?? '';
    const kv = tok[2 * k + 1] ?? '';
    const nl = kv.indexOf('\n');
    return nl < 0 ? { scope, key: kv, value: undefined } : { scope, key: kv.slice(0, nl), value: kv.slice(nl + 1) };
  });
};

const LFS_FILTER: Readonly<Record<string, string>> = {
  'filter.lfs.clean': 'git-lfs clean -- %f',
  'filter.lfs.smudge': 'git-lfs smudge -- %f',
  'filter.lfs.process': 'git-lfs filter-process',
};

const BOOL_RE = /^(true|false|yes|no|on|off|1|0|)$/i;

// Subsection names may be empty or hold any character but NUL and LF (`[filter ""]` is honored
// by `filter=` in .gitattributes), so `.*` with the `s` flag.
const RISKY: readonly RegExp[] = [
  /^filter\..*\.(clean|smudge|process)$/s,
  /^core\.(sshcommand|gitproxy|askpass|worktree|alternaterefscommand)$/,
  /^credential\.(.*\.)?helper$/s,
  /^gpg\.(.*\.)?program$/s,
  /^diff\.external$/,
  /^diff\..*\.(command|textconv)$/s,
  /^merge\..*\.driver$/s,
  /^remote\..*\.(uploadpack|receivepack)$/s,
  /^protocol\.(.*\.)?allow$/s,
  /^uploadpack\.packobjectshook$/,
];

const risky = ({ scope, key, value }: ConfigEntry): boolean => {
  if (scope !== 'local' && scope !== 'worktree') return false;
  if (key in LFS_FILTER && value === LFS_FILTER[key]) return false;
  if (key === 'core.fsmonitor') return !BOOL_RE.test(value ?? '');
  return RISKY.some((re) => re.test(key));
};

export const riskyConfigKeys = (entries: readonly ConfigEntry[]): readonly string[] => {
  return [...new Set(entries.filter(risky).map((e) => e.key))].sort();
};

export const isRepoDir = (dir: TrustedDir, entries: readonly ConfigEntry[]): dir is RepoDir =>
  riskyConfigKeys(entries).length === 0;

export type WorktreeEntry = {
  readonly path: string;
  readonly bare: boolean;
  readonly prunable: boolean;
  readonly branch: string | undefined;
};

type WorktreeScan = {
  readonly done: readonly WorktreeEntry[];
  readonly cur: WorktreeEntry | undefined;
};

const scanWorktree = ({ done, cur }: WorktreeScan, t: string): WorktreeScan => {
  if (t.startsWith('worktree '))
    return {
      done: cur ? [...done, cur] : done,
      cur: { path: t.slice(9), bare: false, prunable: false, branch: undefined },
    };
  if (!cur) return { done, cur };
  if (t === 'bare') return { done, cur: { ...cur, bare: true } };
  if (t.startsWith('branch refs/heads/')) return { done, cur: { ...cur, branch: t.slice(18) } };
  if (t === 'prunable' || t.startsWith('prunable ')) return { done, cur: { ...cur, prunable: true } };
  if (t === '') return { done: [...done, cur], cur: undefined };
  return { done, cur };
};

export const parseWorktreesZ = (out: string): readonly WorktreeEntry[] => {
  const { done, cur } = out.split('\0').reduce<WorktreeScan>(scanWorktree, { done: [], cur: undefined });
  return cur ? [...done, cur] : done;
};

export const parseGitFile = (content: string): string | undefined => {
  const m = /^gitdir: *(.+?)\s*$/m.exec(content);
  return m?.[1];
};
