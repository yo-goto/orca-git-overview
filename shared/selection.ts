import { usesTree, type Tab } from './prefs';

export type Load = 'files' | 'graph' | 'tree';

export function loadsFor(event: 'select' | 'rescan' | 'tab', tab: Tab, hasGraph: boolean): Load[] {
  const loads: Load[] = event === 'tab' ? [] : ['files'];
  const graphDue = event === 'select' || hasGraph === (event === 'rescan');
  if (tab === 'graph' && graphDue) loads.push('graph');
  if (usesTree(tab)) loads.push('tree');
  return loads;
}

export function afterScan(
  prev: { root: string; selected: string | null; note: string },
  scan: { root: string; repos: { path: string }[] },
): { note: string; selectionGone: boolean } {
  return {
    note: prev.root && prev.root !== scan.root ? '' : prev.note,
    selectionGone: !!prev.selected && !scan.repos.some((r) => r.path === prev.selected),
  };
}
