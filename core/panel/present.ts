import type { AgentTarget, OpenFailure, OpenOutcome, RepoStatus } from '../../protocol/protocol';

import type { Key, Translate } from '../i18n/i18n';
import type { Summary } from '../repo/summary';

const OPEN_FAILURE_KEY: Readonly<Record<OpenFailure, Key>> = {
  'no-workspace': 'reasonNoWorkspace',
  'preview-dir-unsafe': 'reasonPreviewUnsafe',
};

export const diffOpenNote = (outcome: OpenOutcome, path: string, t: Translate): string =>
  outcome.opened ? '' : t(OPEN_FAILURE_KEY[outcome.reason], { path });

export const openNote = (opened: boolean, failure: Key, path: string, t: Translate): string =>
  opened ? '' : t(failure, { path });

export const sourceText = (source: string, t: Translate): string => {
  if (source.startsWith('workspace:')) return t('sourceWorkspace', { name: source.slice(10) });
  return t(source === 'ambiguous' ? 'sourceAmbiguous' : 'sourceSetting');
};

type Chip = { readonly key: Key; readonly n: number; readonly cls: string };

export const summaryChips = (s: Summary): readonly Chip[] => {
  const chip = (show: boolean, key: Key, n: number, cls: string): readonly Chip[] => (show ? [{ key, n, cls }] : []);
  return [
    { key: s.total === 1 ? 'sumRepos1' : 'sumRepos', n: s.total, cls: '' },
    ...chip(s.errors > 0, 'sumErrors', s.errors, 'c-danger'),
    ...chip(s.conflicts > 0, 'sumConflicts', s.conflicts, 'c-danger'),
    ...chip(s.dirty > 0, 'sumDirty', s.dirty, 'c-warn'),
    ...chip(s.behind > 0, 'sumBehind', s.behind, 'c-info'),
    ...chip(s.ahead > 0, 'sumAhead', s.ahead, ''),
    ...chip(s.branches > 1, 'sumBranches', s.branches, 'c-info'),
    ...chip(s.total > 0 && !s.errors && !s.conflicts && !s.dirty && !s.behind, 'sumClean', 0, 'c-ok'),
  ];
};

export const repoCounts = (
  r: RepoStatus,
): readonly { readonly label: string; readonly cls: string; readonly title: Key }[] => {
  const counts: readonly (readonly [number, string, string, Key])[] = [
    [r.conflicts, '!', 'p-danger', 'groupConflicts'],
    [r.staged, 'S', 'p-ok', 'groupStaged'],
    [r.unstaged, 'M', 'p-warn', 'groupChanges'],
    [r.untracked, '?', 'p-dim', 'groupUntracked'],
  ];
  return counts.flatMap(([n, mark, cls, title]) => (n ? [{ label: `${n} ${mark}`, cls, title }] : []));
};

export const bulkTip = (unstage: boolean, scope: 'folder' | 'all'): Key => {
  if (scope === 'all') return unstage ? 'tipUnstageAll' : 'tipStageAll';
  return unstage ? 'tipUnstageFolder' : 'tipStageFolder';
};

export const agentChoice = ({
  agents,
  chats,
}: {
  readonly agents: readonly AgentTarget[];
  readonly chats: number;
}):
  | { readonly kind: 'send'; readonly terminalId: string }
  | { readonly kind: 'menu' }
  | { readonly kind: 'note'; readonly key: Key } => {
  const [first] = agents;
  if (first && agents.length === 1) return { kind: 'send', terminalId: first.terminalId };
  if (agents.length > 1) return { kind: 'menu' };
  return { kind: 'note', key: chats > 0 ? 'chatsOnly' : 'noAgents' };
};

export const isCommitShortcut = (e: {
  readonly key: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
}): boolean => e.key === 'Enter' && (e.metaKey || e.ctrlKey);

export const canCommit = (staged: number, committing: boolean): boolean => staged > 0 && !committing;

type BranchRef = { readonly name: string; readonly remote: boolean; readonly current: boolean };

export const isShownBranch = (b: BranchRef, target: BranchRef | undefined): boolean =>
  b.current || (!!target && target.name === b.name && target.remote === b.remote);

export const rowDir = (path: string, tree: boolean, origPath?: string): string => {
  const i = path.lastIndexOf('/');
  const dir = tree ? '' : i >= 0 ? path.slice(0, i) : '.';
  return dir + (origPath !== undefined ? ` ← ${origPath}` : '');
};
