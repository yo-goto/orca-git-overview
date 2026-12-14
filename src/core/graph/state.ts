import type { FileEntry, GraphCommit } from '../../protocol/protocol';

import { failed, loaded, LOADING, type Remote } from '../remote';

export type CommitDetail = {
  readonly body: string;
  readonly files: readonly FileEntry[];
};

export type OpenCommit = {
  readonly hash: string;
  readonly detail: Remote<CommitDetail>;
  readonly fileSel: FileEntry | undefined;
};

export type GraphData = {
  readonly commits: readonly GraphCommit[];
  readonly head: string | undefined;
  readonly hasMore: boolean;
  readonly loading: boolean;
  readonly limit: number;
  readonly branch: string;
  readonly commit: OpenCommit | undefined;
  readonly notice: string;
};

export const emptyGraph = (limit: number, branch: string): GraphData => ({
  commits: [],
  head: undefined,
  hasMore: false,
  loading: true,
  limit,
  branch,
  commit: undefined,
  notice: '',
});

export const beginGraphLoad = <G extends GraphData>(g: G, limit: number, branch: string): G => ({
  ...g,
  loading: true,
  limit,
  branch,
  notice: '',
});

export const closeCommit = <G extends GraphData>(g: G): G => ({ ...g, commit: undefined });

export type GraphPage = { readonly commits: readonly GraphCommit[]; readonly head?: string; readonly hasMore: boolean };

export const applyGraph = <G extends GraphData>(g: G, page: GraphPage): G => {
  const kept = g.commit && page.commits.some((c) => c.hash === g.commit?.hash) ? g.commit : undefined;
  return { ...g, commits: page.commits, head: page.head, hasMore: page.hasMore, commit: kept };
};

export const beginCommit = <G extends GraphData>(g: G, hash: string): G => ({
  ...g,
  commit: { hash, detail: LOADING, fileSel: undefined },
});

// oxfmt-ignore
type CommitResult =
  | { readonly detail: CommitDetail }
  | { readonly error: string };

export const endCommit = <G extends GraphData>(g: G, hash: string, result: CommitResult): G => {
  if (g.commit?.hash !== hash) return g;
  const detail = 'error' in result ? failed(g.commit.detail, result.error) : loaded(result.detail);
  return { ...g, commit: { ...g.commit, detail } };
};

export const selectCommitFile = <G extends GraphData>(g: G, hash: string, file: FileEntry): G =>
  g.commit?.hash === hash ? { ...g, commit: { ...g.commit, fileSel: file } } : g;
