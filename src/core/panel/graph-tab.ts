import type { Branch, GraphCommit, GraphRef, ReadableRepo } from '../../protocol/protocol';

import { REMOTE_REFS } from '../git/parse';
import { CURRENT_BRANCH, graphRows } from '../graph/layout';
import type { GraphData } from '../graph/state';
import { dirtyCount } from '../repo/summary';

export type GraphTabInput = {
  /** `undefined` until the first load starts. */
  readonly graph: GraphData | undefined;
  readonly repo: ReadableRepo;
  readonly branches: readonly Branch[];
  readonly remotes: boolean;
};

// oxfmt-ignore
export type BranchOption = {
  /** The value the load request takes: empty for all branches. */
  readonly value: string;
  readonly selected: boolean;
  readonly label:
    | { readonly type: 'all' }
    | { readonly type: 'current'; readonly branch: { readonly type: 'detached' } | { readonly type: 'named'; readonly name: string } }
    | { readonly type: 'named'; readonly name: string };
};

// oxfmt-ignore
export type GraphLine =
  | { readonly type: 'uncommitted'; readonly files: number }
  | { readonly type: 'commit'; readonly commit: GraphCommit; readonly current: boolean };

type LayoutInput = Pick<ReturnType<typeof graphRows>, 'rows' | 'key'> & { readonly head: string | undefined };

// oxfmt-ignore
export type GraphTabView =
  | { readonly type: 'loading' }
  | {
      readonly type: 'ready';
      readonly branches: readonly BranchOption[];
      readonly remotes: boolean;
      readonly loading: boolean;
      readonly notice: string | undefined;
      /** One row for each of `lines`, in the same order. */
      readonly layout: LayoutInput;
      readonly lines: readonly GraphLine[];
      readonly scrollKey: string;
      readonly hasMore: boolean;
      /** What the next load starts from: the request for one more page adds `GRAPH_PAGE` to it. */
      readonly limit: number;
    };

type BranchName = { readonly name: string; readonly remote: boolean };

/** What the graph load takes to show one branch. A local branch may have the name of a remote one, so a remote one goes by its full ref. */
export const graphFilter = ({ name, remote }: BranchName): string => (remote ? `${REMOTE_REFS}${name}` : name);

/** The branch a ref label offers to switch to: none for a tag and for the checked out branch. */
export const switchTarget = (ref: GraphRef, branches: readonly Branch[]): Branch | undefined =>
  ref.kind === 'tag'
    ? undefined
    : branches.find((b) => b.name === ref.name && b.remote === (ref.kind === 'remote') && !b.current);

const listedOptions = (graph: GraphData, repo: ReadableRepo, branches: readonly Branch[]): readonly BranchOption[] => [
  { value: '', selected: !graph.branch, label: { type: 'all' } },
  {
    value: CURRENT_BRANCH,
    selected: graph.branch === CURRENT_BRANCH,
    label: { type: 'current', branch: repo.detached ? { type: 'detached' } : { type: 'named', name: repo.branch } },
  },
  ...branches
    .filter((b) => !b.remote)
    .map((b): BranchOption => ({
      value: b.name,
      selected: graph.branch === b.name,
      label: { type: 'named', name: b.name },
    })),
];

// A remote branch is picked outside the selector: it is added so that the selector names what is shown.
const branchOptions = (graph: GraphData, repo: ReadableRepo, branches: readonly Branch[]): readonly BranchOption[] => {
  const options = listedOptions(graph, repo, branches);
  if (options.some((o) => o.selected)) return options;
  const name = graph.branch.startsWith(REMOTE_REFS) ? graph.branch.slice(REMOTE_REFS.length) : graph.branch;
  return [...options, { value: graph.branch, selected: true, label: { type: 'named', name } }];
};

export const graphTabView = ({ graph, repo, branches, remotes }: GraphTabInput): GraphTabView => {
  if (graph === undefined) return { type: 'loading' };
  const files = dirtyCount(repo);
  const { rows, uncommitted, key } = graphRows(graph.commits, graph.head, { branch: graph.branch, dirty: files > 0 });
  return {
    type: 'ready',
    branches: branchOptions(graph, repo, branches),
    remotes,
    loading: graph.loading,
    notice: graph.notice === '' ? undefined : graph.notice,
    layout: { rows, key, head: graph.head },
    lines: [
      ...(uncommitted ? [{ type: 'uncommitted', files } as const] : []),
      ...graph.commits.map((commit): GraphLine => ({
        type: 'commit',
        commit,
        current: graph.commit?.hash === commit.hash,
      })),
    ],
    scrollKey: `graph:${repo.path}:${graph.branch}`,
    hasMore: graph.hasMore,
    limit: graph.limit,
  };
};
