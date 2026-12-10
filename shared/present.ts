import type { AgentTarget, RepoStatus } from '../protocol/protocol';
import type { Key, Translate } from './i18n';
import type { Summary } from './summary';

export function openFailureKey(reason: string | undefined): Key {
  if (reason === 'preview-dir-unsafe') return 'reasonPreviewUnsafe';
  return reason === 'no-workspace' ? 'reasonNoWorkspace' : 'diffNotOpened';
}

export const openNote = (opened: boolean, failure: Key, path: string, t: Translate): string =>
  opened ? '' : t(failure, { path });

export function sourceText(source: string, t: Translate): string {
  if (source.startsWith('workspace:')) return t('sourceWorkspace', { name: source.slice(10) });
  return t(source === 'ambiguous' ? 'sourceAmbiguous' : 'sourceSetting');
}

export function summaryChips(s: Summary): { key: Key; n: number; cls: string }[] {
  const chips: { key: Key; n: number; cls: string }[] = [
    { key: s.total === 1 ? 'sumRepos1' : 'sumRepos', n: s.total, cls: '' },
  ];
  const add = (show: boolean, key: Key, n: number, cls: string): void => {
    if (show) chips.push({ key, n, cls });
  };
  add(s.errors > 0, 'sumErrors', s.errors, 'c-danger');
  add(s.conflicts > 0, 'sumConflicts', s.conflicts, 'c-danger');
  add(s.dirty > 0, 'sumDirty', s.dirty, 'c-warn');
  add(s.behind > 0, 'sumBehind', s.behind, 'c-info');
  add(s.ahead > 0, 'sumAhead', s.ahead, '');
  add(s.branches > 1, 'sumBranches', s.branches, 'c-info');
  add(s.total > 0 && !s.errors && !s.conflicts && !s.dirty && !s.behind, 'sumClean', 0, 'c-ok');
  return chips;
}

export function repoCounts(r: RepoStatus): { label: string; cls: string; title: Key }[] {
  const counts: [number, string, string, Key][] = [
    [r.conflicts, '!', 'p-danger', 'groupConflicts'],
    [r.staged, 'S', 'p-ok', 'groupStaged'],
    [r.unstaged, 'M', 'p-warn', 'groupChanges'],
    [r.untracked, '?', 'p-dim', 'groupUntracked'],
  ];
  return counts.flatMap(([n, mark, cls, title]) => (n ? [{ label: `${n} ${mark}`, cls, title }] : []));
}

export function bulkTip(unstage: boolean, scope: 'folder' | 'all'): Key {
  if (scope === 'all') return unstage ? 'tipUnstageAll' : 'tipStageAll';
  return unstage ? 'tipUnstageFolder' : 'tipStageFolder';
}

export function agentChoice({
  agents,
  chats,
}: {
  agents: AgentTarget[];
  chats: number;
}): { kind: 'send'; terminalId: string } | { kind: 'menu' } | { kind: 'note'; key: Key } {
  const [first] = agents;
  if (first && agents.length === 1) return { kind: 'send', terminalId: first.terminalId };
  if (agents.length > 1) return { kind: 'menu' };
  return { kind: 'note', key: chats > 0 ? 'chatsOnly' : 'noAgents' };
}

export const isCommitShortcut = (e: { key: string; metaKey: boolean; ctrlKey: boolean }): boolean =>
  e.key === 'Enter' && (e.metaKey || e.ctrlKey);

export const canCommit = (staged: number, committing: boolean): boolean => staged > 0 && !committing;

type BranchRef = { name: string; remote: boolean; current: boolean };

export const isShownBranch = (b: BranchRef, target: BranchRef | null): boolean =>
  b.current || (!!target && target.name === b.name && target.remote === b.remote);

export function rowDir(path: string, tree: boolean, origPath?: string): string {
  const i = path.lastIndexOf('/');
  const dir = tree ? '' : i >= 0 ? path.slice(0, i) : '.';
  return dir + (origPath ? ` ← ${origPath}` : '');
}
