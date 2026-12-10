import type { ChangedFile } from '../protocol/protocol';

export interface ExplorerFile {
  path: string;
  code: string | null;
}

export const RANK: Record<string, number> = { U: 7, D: 6, A: 5, '?': 4, R: 3, C: 3, T: 2, M: 1 };

export const stronger = (a: string | null | undefined, b: string): string =>
  a && (RANK[a] ?? 0) >= (RANK[b] ?? 0) ? a : b;

export function explorerFiles(paths: string[], changes: ChangedFile[]): ExplorerFile[] {
  const codes = new Map<string, string | null>(paths.map((p) => [p, null]));
  const deleted = new Set<string>();
  const untracked = new Set<string>();
  for (const c of changes) {
    if (c.code === 'D') deleted.add(c.path);
    else if (codes.has(c.path)) codes.set(c.path, stronger(codes.get(c.path), c.code));
    if (c.code === '?') untracked.add(c.path);
  }
  for (const p of deleted) if (!untracked.has(p)) codes.delete(p);
  return [...codes].map(([path, code]) => ({ path, code })).sort((a, b) => a.path.localeCompare(b.path));
}

export function folderCodes(files: ExplorerFile[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const { path, code } of files) {
    if (!code) continue;
    for (let i = path.indexOf('/'); i >= 0; i = path.indexOf('/', i + 1)) {
      const dir = path.slice(0, i);
      out.set(dir, stronger(out.get(dir), code));
    }
  }
  return out;
}

const PLAIN = /^[\w@%+=:,./~-]+$/;

export function agentRef(workspacePath: string, path: string): string {
  const base = workspacePath.replace(/[\\/]+$/, '');
  const rel = base && path.startsWith(`${base}/`) ? path.slice(base.length + 1) : '';
  if (rel) return PLAIN.test(rel) ? `@${rel}` : `@"${rel}"`;
  return PLAIN.test(path) ? path : `'${path.replaceAll("'", `'\\''`)}'`;
}
