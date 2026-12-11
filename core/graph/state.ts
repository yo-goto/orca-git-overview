import type { FileEntry, GraphCommit } from '../../protocol/protocol';
import { failed, loaded, LOADING, type Remote } from '../remote';

export type CommitDetail = {
  readonly body: string;
  readonly files: readonly FileEntry[];
};

export type OpenCommit = {
  readonly hash: string;
  readonly detail: Remote<CommitDetail>;
  readonly fileSel: FileEntry | null;
};

export type GraphData = {
  readonly commits: readonly GraphCommit[];
  readonly head: string | null;
  readonly hasMore: boolean;
  readonly loading: boolean;
  readonly limit: number;
  readonly branch: string;
  readonly commit: OpenCommit | null;
  readonly note: string;
};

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

export const beginGraphLoad = <G extends GraphData>(g: G, limit: number, branch: string): G => ({
  ...g,
  loading: true,
  limit,
  branch,
  note: '',
});

export const closeCommit = <G extends GraphData>(g: G): G => ({ ...g, commit: null });

export const applyGraph = <G extends GraphData>(g: G, page: Pick<GraphData, 'commits' | 'head' | 'hasMore'>): G => {
  const kept = g.commit && page.commits.some((c) => c.hash === g.commit?.hash) ? g.commit : null;
  return { ...g, commits: page.commits, head: page.head, hasMore: page.hasMore, commit: kept };
};

export const beginCommit = <G extends GraphData>(g: G, hash: string): G => ({
  ...g,
  commit: { hash, detail: LOADING, fileSel: null },
});

export const endCommit = <G extends GraphData>(
  g: G,
  hash: string,
  result: { readonly detail: CommitDetail } | { readonly error: string },
): G => {
  if (g.commit?.hash !== hash) return g;
  const detail = 'error' in result ? failed(g.commit.detail, result.error) : loaded(result.detail);
  return { ...g, commit: { ...g.commit, detail } };
};

export const selectCommitFile = <G extends GraphData>(g: G, hash: string, file: FileEntry): G =>
  g.commit?.hash === hash ? { ...g, commit: { ...g.commit, fileSel: file } } : g;
