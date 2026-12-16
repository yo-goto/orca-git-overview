import { usesTree, type Tab } from './prefs';

export type Load = 'files' | 'graph' | 'tree' | 'pr';

export const loadsFor = (event: 'select' | 'rescan' | 'tab', tab: Tab, hasGraph: boolean): readonly Load[] => {
  const graphDue = event === 'select' || hasGraph === (event === 'rescan');
  return [
    ...(event === 'tab' ? [] : (['files'] as const)),
    ...(tab === 'graph' && graphDue ? (['graph'] as const) : []),
    ...(usesTree(tab) ? (['tree'] as const) : []),
    // gh asks GitHub: only for the tab that shows the answer
    ...(tab === 'pr' && event !== 'rescan' ? (['pr'] as const) : []),
  ];
};

type PrevSelection = { readonly root: string; readonly selected: string | undefined; readonly notice: string };
type RepoScan = { readonly root: string; readonly repos: readonly { readonly path: string }[] };

export const afterScan = (
  prev: PrevSelection,
  scan: RepoScan,
): { readonly notice: string; readonly selectionGone: boolean } => {
  return {
    notice: prev.root && prev.root !== scan.root ? '' : prev.notice,
    selectionGone: prev.selected !== undefined && !scan.repos.some((r) => r.path === prev.selected),
  };
};
