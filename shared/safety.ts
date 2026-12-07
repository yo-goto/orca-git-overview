
export function isInside(child: string, parent: string): boolean {
  const p = parent.replace(/[\\/]+$/, '');
  if (p === '') return child.startsWith('/');
  return child === p || child.startsWith(p + '/') || child.startsWith(p + '\\');
}

export const insideAny = (child: string, parents: string[]): boolean =>
  parents.some((p) => isInside(child, p));

export function parseTrustedDirs(raw: unknown, delimiter: string, home: string): string[] {
  if (typeof raw !== 'string') return [];
  const out: string[] = [];
  for (const part of raw.split('\n').flatMap((l) => l.split(delimiter))) {
    let p = part.trim();
    if (!p) continue;
    if (p === '~' || p.startsWith('~/')) p = home + p.slice(1);
    if (p.startsWith('/') || /^[A-Za-z]:[\\/]/.test(p)) out.push(p);
  }
  return out;
}

export interface AutoTrust {
  root: string;
  depth: number;
}

export function parseAutoTrust(raw: unknown): number | null {
  if (raw === 'off') return null;
  return raw === 'children' ? 1 : 0;
}

export function autoTrusts(auto: AutoTrust | null, path: string): boolean {
  if (!auto) return false;
  const root = auto.root.replace(/[\\/]+$/, '');
  if (path === root) return true;
  if (auto.depth < 1 || !isInside(path, root)) return false;
  const rest = path.slice(root.length + 1);
  return rest !== '' && !/[\\/]/.test(rest);
}

export function appendTrustedDir(raw: string, dir: string, delimiter: string): string {
  const parts = raw
    .split('\n')
    .flatMap((l) => l.split(delimiter))
    .map((p) => p.trim())
    .filter(Boolean);
  return [...parts, dir].join(delimiter);
}

export interface ConfigEntry {
  scope: string;
  key: string;
  value: string | null;
}

export function parseConfigZ(out: string): ConfigEntry[] {
  const tok = out.split('\0');
  const res: ConfigEntry[] = [];
  for (let i = 0; i + 1 < tok.length; i += 2) {
    const scope = tok[i];
    const kv = tok[i + 1];
    const nl = kv.indexOf('\n');
    res.push(
      nl < 0
        ? { scope, key: kv, value: null }
        : { scope, key: kv.slice(0, nl), value: kv.slice(nl + 1) },
    );
  }
  return res;
}

const LFS_FILTER: Record<string, string> = {
  'filter.lfs.clean': 'git-lfs clean -- %f',
  'filter.lfs.smudge': 'git-lfs smudge -- %f',
  'filter.lfs.process': 'git-lfs filter-process',
};

const BOOL_RE = /^(true|false|yes|no|on|off|1|0|)$/i;

const RISKY: RegExp[] = [
  /^filter\..+\.(clean|smudge|process)$/,
  /^core\.(sshcommand|gitproxy|askpass|worktree|alternaterefscommand)$/,
  /^credential\.(.+\.)?helper$/,
  /^gpg\.(.+\.)?program$/,
  /^diff\.external$/,
  /^diff\..+\.(command|textconv)$/,
  /^merge\..+\.driver$/,
  /^remote\..+\.(uploadpack|receivepack)$/,
  /^protocol\.(.+\.)?allow$/,
  /^uploadpack\.packobjectshook$/,
];

export function riskyConfigKeys(entries: ConfigEntry[]): string[] {
  const hits = new Set<string>();
  for (const { scope, key, value } of entries) {
    if (scope !== 'local' && scope !== 'worktree') continue;
    if (key in LFS_FILTER && value === LFS_FILTER[key]) continue;
    if (key === 'core.fsmonitor') {
      if (!BOOL_RE.test(value ?? '')) hits.add(key);
      continue;
    }
    if (RISKY.some((re) => re.test(key))) hits.add(key);
  }
  return [...hits].sort();
}

export interface WorktreeEntry {
  path: string;
  bare: boolean;
  prunable: boolean;
}

export function parseWorktreesZ(out: string): WorktreeEntry[] {
  const res: WorktreeEntry[] = [];
  let cur: WorktreeEntry | null = null;
  for (const t of out.split('\0')) {
    if (t.startsWith('worktree ')) {
      if (cur) res.push(cur);
      cur = { path: t.slice(9), bare: false, prunable: false };
    } else if (!cur) continue;
    else if (t === 'bare') cur.bare = true;
    else if (t === 'prunable' || t.startsWith('prunable ')) cur.prunable = true;
    else if (t === '') {
      res.push(cur);
      cur = null;
    }
  }
  if (cur) res.push(cur);
  return res;
}

export function parseGitFile(content: string): string | null {
  const m = /^gitdir: *(.+?)\s*$/m.exec(content);
  return m ? m[1] : null;
}
