import type { FileEntry, GraphCommit } from '../src/protocol';

export interface GraphData {
  commits: GraphCommit[];
  head: string | null;
  hasMore: boolean;
  loading: boolean;
  limit: number;
  branch: string;
  sel: string | null;
  detail: { body: string; files: FileEntry[] } | null;
  fileSel: FileEntry | null;
  note: string;
}

export const emptyGraph = (limit: number, branch: string): GraphData => ({
  commits: [],
  head: null,
  hasMore: false,
  loading: true,
  limit,
  branch,
  sel: null,
  detail: null,
  fileSel: null,
  note: '',
});

export function beginGraphLoad(g: GraphData, limit: number, branch: string): void {
  g.loading = true;
  g.limit = limit;
  g.branch = branch;
  if (!g.sel) g.note = '';
}

export function closeCommit(g: GraphData): void {
  g.sel = null;
  g.detail = null;
  g.fileSel = null;
}

export function applyGraph(g: GraphData, page: Pick<GraphData, 'commits' | 'head' | 'hasMore'>): void {
  g.commits = page.commits;
  g.head = page.head;
  g.hasMore = page.hasMore;
  if (g.sel && !page.commits.some((c) => c.hash === g.sel)) closeCommit(g);
}

export function beginCommit(g: GraphData, hash: string, note: string): void {
  closeCommit(g);
  g.sel = hash;
  g.note = note;
}

export function endCommit(
  g: GraphData,
  hash: string,
  result: { detail: GraphData['detail'] } | { error: string },
): void {
  if (g.sel !== hash) return;
  if ('error' in result) g.note = result.error;
  else {
    g.detail = result.detail;
    g.note = '';
  }
}
