export const PANE_KEYS = { repos: 'pane:repos', repo: 'pane:repo', commit: 'pane:commit' } as const;

export type PaneId = keyof typeof PANE_KEYS;

/** `fit`: as tall as its content, up to `maxShare` of the panes. `fill`: takes its weight of the height left. */
// oxfmt-ignore
export type PaneSize =
  | { readonly type: 'collapsed' }
  | { readonly type: 'fit'; readonly maxShare: number }
  | { readonly type: 'fill'; readonly weight: number };

export type PaneInput = {
  /** Keys of `PANE_KEYS` for the panes the user collapsed. */
  readonly closed: ReadonlySet<string>;
  readonly hasRepo: boolean;
  readonly hasCommit: boolean;
  /** Largest share of the repositories pane while another pane is open. */
  readonly reposR: number;
  /** Share of the repo pane in the height it splits with the commit pane. */
  readonly paneR: number;
};

export type PaneLayout = {
  readonly repos: PaneSize;
  readonly repo: PaneSize | undefined;
  readonly commit: PaneSize | undefined;
  readonly reposSplitter: boolean;
  readonly commitSplitter: boolean;
};

const COLLAPSED: PaneSize = { type: 'collapsed' };

const fill = (weight: number): PaneSize => ({ type: 'fill', weight });

export const paneLayout = ({ closed, hasRepo, hasCommit, reposR, paneR }: PaneInput): PaneLayout => {
  const reposOpen = !closed.has(PANE_KEYS.repos);
  const repoOpen = hasRepo && !closed.has(PANE_KEYS.repo);
  const commitOpen = hasRepo && hasCommit && !closed.has(PANE_KEYS.commit);
  const both = repoOpen && commitOpen;

  const reposSize = (): PaneSize => {
    if (!reposOpen) return COLLAPSED;
    return repoOpen || commitOpen ? { type: 'fit', maxShare: reposR } : fill(1);
  };

  return {
    repos: reposSize(),
    repo: hasRepo ? (repoOpen ? fill(both ? paneR : 1) : COLLAPSED) : undefined,
    commit: hasRepo && hasCommit ? (commitOpen ? fill(both ? 1 - paneR : 1) : COLLAPSED) : undefined,
    reposSplitter: reposOpen && repoOpen,
    commitSplitter: both,
  };
};
