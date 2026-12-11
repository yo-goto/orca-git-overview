import { usesTree, type Tab } from './prefs';

export type Load = 'files' | 'graph' | 'tree';

export const loadsFor = (event: 'select' | 'rescan' | 'tab', tab: Tab, hasGraph: boolean): readonly Load[] => {
  const graphDue = event === 'select' || hasGraph === (event === 'rescan');
  return [
    ...(event === 'tab' ? [] : (['files'] as const)),
    ...(tab === 'graph' && graphDue ? (['graph'] as const) : []),
    ...(usesTree(tab) ? (['tree'] as const) : []),
  ];
};

export const afterScan = (
  prev: { readonly root: string; readonly selected: string | undefined; readonly note: string },
  scan: { readonly root: string; readonly repos: readonly { readonly path: string }[] },
): { readonly note: string; readonly selectionGone: boolean } => {
  return {
    note: prev.root && prev.root !== scan.root ? '' : prev.note,
    selectionGone: prev.selected !== undefined && !scan.repos.some((r) => r.path === prev.selected),
  };
};
