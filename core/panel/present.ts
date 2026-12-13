import type { AgentTarget, OpenFailure, OpenOutcome, ReadableRepo } from '../../protocol/protocol';

import type { Key, Translate } from '../i18n/i18n';
import type { Summary } from '../repo/summary';
import type { SemanticStatus } from '../status';

const OPEN_FAILURE_KEY: Readonly<Record<OpenFailure, Key>> = {
  'no-workspace': 'reasonNoWorkspace',
  'preview-dir-unsafe': 'reasonPreviewUnsafe',
};

export const openOutcomeNote = (outcome: OpenOutcome, path: string, t: Translate): string =>
  outcome.opened ? '' : t(OPEN_FAILURE_KEY[outcome.reason], { path });

export const sourceText = (source: string, t: Translate): string => {
  if (source.startsWith('workspace:')) return t('sourceWorkspace', { name: source.slice(10) });
  return t(source === 'ambiguous' ? 'sourceAmbiguous' : 'sourceSetting');
};

type Chip = { readonly key: Key; readonly n: number; readonly status?: SemanticStatus };

export const summaryChips = (s: Summary): readonly Chip[] => {
  const chip = (show: boolean, c: Chip): readonly Chip[] => (show ? [c] : []);
  return [
    { key: s.total === 1 ? 'sumRepos1' : 'sumRepos', n: s.total },
    ...chip(s.errors > 0, { key: 'sumErrors', n: s.errors, status: 'danger' }),
    ...chip(s.conflicts > 0, { key: 'sumConflicts', n: s.conflicts, status: 'danger' }),
    ...chip(s.dirty > 0, { key: 'sumDirty', n: s.dirty, status: 'warn' }),
    ...chip(s.behind > 0, { key: 'sumBehind', n: s.behind, status: 'info' }),
    ...chip(s.ahead > 0, { key: 'sumAhead', n: s.ahead }),
    ...chip(s.branches > 1, { key: 'sumBranches', n: s.branches, status: 'info' }),
    ...chip(s.total > 0 && !s.errors && !s.conflicts && !s.dirty && !s.behind, { key: 'sumClean', n: 0, status: 'ok' }),
  ];
};

type Count = { readonly label: string; readonly status: SemanticStatus | undefined; readonly title: Key };

export const repoCounts = (r: ReadableRepo): readonly Count[] => {
  const counts: readonly (readonly [number, string, SemanticStatus | undefined, Key])[] = [
    [r.conflicts, '!', 'danger', 'groupConflicts'],
    [r.staged, 'S', 'ok', 'groupStaged'],
    [r.unstaged, 'M', 'warn', 'groupChanges'],
    [r.untracked, '?', undefined, 'groupUntracked'],
  ];
  return counts.flatMap(([n, mark, status, title]) => (n ? [{ label: `${n} ${mark}`, status, title }] : []));
};

export const bulkTip = (unstage: boolean, scope: 'folder' | 'all'): Key => {
  if (scope === 'all') return unstage ? 'tipUnstageAll' : 'tipStageAll';
  return unstage ? 'tipUnstageFolder' : 'tipStageFolder';
};

type AgentTargets = { readonly agents: readonly AgentTarget[]; readonly chats: number };

export const agentChoice = ({
  agents,
  chats,
}: AgentTargets):
  | { readonly kind: 'send'; readonly terminalId: string }
  | { readonly kind: 'menu' }
  | { readonly kind: 'note'; readonly key: Key } => {
  const [first] = agents;
  if (first && agents.length === 1) return { kind: 'send', terminalId: first.terminalId };
  if (agents.length > 1) return { kind: 'menu' };
  return { kind: 'note', key: chats > 0 ? 'chatsOnly' : 'noAgents' };
};

type ShortcutKey = { readonly key: string; readonly metaKey: boolean; readonly ctrlKey: boolean };

export const isCommitShortcut = (e: ShortcutKey): boolean => e.key === 'Enter' && (e.metaKey || e.ctrlKey);

type CommitAttempt = { readonly staged: number; readonly message: string; readonly committing: boolean };

export const commitChoice = ({
  staged,
  message,
  committing,
}: CommitAttempt):
  | { readonly kind: 'busy' }
  | { readonly kind: 'note'; readonly key: Key }
  | { readonly kind: 'commit'; readonly message: string } => {
  if (committing) return { kind: 'busy' };
  if (staged === 0) return { kind: 'note', key: 'commitNothing' };
  if (message.trim() === '') return { kind: 'note', key: 'commitEmpty' };
  return { kind: 'commit', message };
};

type BranchRef = { readonly name: string; readonly remote: boolean; readonly current: boolean };

export const isShownBranch = (b: BranchRef, target: BranchRef | undefined): boolean =>
  b.current || (!!target && target.name === b.name && target.remote === b.remote);

export const rowDir = (path: string, tree: boolean, origPath?: string): string => {
  const i = path.lastIndexOf('/');
  const dir = tree ? '' : i >= 0 ? path.slice(0, i) : '.';
  return dir + (origPath !== undefined ? ` ← ${origPath}` : '');
};
