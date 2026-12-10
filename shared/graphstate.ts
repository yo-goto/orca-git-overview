import type { FileEntry, GraphCommit } from '../protocol/protocol';
import { failed, loaded, LOADING, type Remote } from './remote';

export interface CommitDetail {
  body: string;
  files: FileEntry[];
}

export interface OpenCommit {
  hash: string;
  detail: Remote<CommitDetail>;
  fileSel: FileEntry | null;
}

export interface GraphData {
  commits: GraphCommit[];
  head: string | null;
  hasMore: boolean;
  loading: boolean;
  limit: number;
  branch: string;
  commit: OpenCommit | null;
  note: string;
}

export const emptyGraph = (limit: number, branch: string): GraphData => ({
  commits: [],
  head: null,
  hasMore: false,
  loading: true,
  limit,
  branch,
  commit: null,
  note: '',
});

export function beginGraphLoad(g: GraphData, limit: number, branch: string): void {
  g.loading = true;
  g.limit = limit;
  g.branch = branch;
  g.note = '';
}

export function closeCommit(g: GraphData): void {
  g.commit = null;
}

export function applyGraph(g: GraphData, page: Pick<GraphData, 'commits' | 'head' | 'hasMore'>): void {
  g.commits = page.commits;
  g.head = page.head;
  g.hasMore = page.hasMore;
  if (g.commit && !page.commits.some((c) => c.hash === g.commit?.hash)) closeCommit(g);
}

export function beginCommit(g: GraphData, hash: string): void {
  g.commit = { hash, detail: LOADING, fileSel: null };
}

export function endCommit(g: GraphData, hash: string, result: { detail: CommitDetail } | { error: string }): void {
  if (g.commit?.hash !== hash) return;
  g.commit.detail = 'error' in result ? failed(g.commit.detail, result.error) : loaded(result.detail);
}
