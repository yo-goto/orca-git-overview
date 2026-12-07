import type { ChangedFile } from '../src/protocol';

export interface ExplorerFile {
  path: string;
  code: string | null;
}

const RANK: Record<string, number> = { U: 7, D: 6, A: 5, '?': 4, R: 3, C: 3, T: 2, M: 1 };

const stronger = (a: string | null | undefined, b: string): string => (a && (RANK[a] ?? 0) >= (RANK[b] ?? 0) ? a : b);

export function explorerFiles(paths: string[], changes: ChangedFile[]): ExplorerFile[] {
  const codes = new Map<string, string | null>(paths.map((p) => [p, null]));
  for (const c of changes) codes.set(c.path, stronger(codes.get(c.path), c.code));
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
