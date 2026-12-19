import { type ChangeGroup, type OpenOutcome, type RepoStatus } from '../protocol/protocol';

import { type Key } from '../core/i18n/i18n';
import { agentChoice, openOutcomeNotice } from '../core/panel/present';

import { showAgentMenu } from './menu';
import { call } from './rpc';
import { t, dispatch, S } from './state';

type DiffTarget = {
  readonly file: string;
  readonly changeGroup: ChangeGroup;
  readonly hash?: string;
  readonly origFile?: string;
};
type FileRef = { readonly path: string };

/** Opens the diff in the workspace's center tab, titled `<file-name>.gitdiff` (reused for the same name). */
export const previewDiff = async (repo: RepoStatus, input: DiffTarget): Promise<void> => {
  const r = await call(
    'file.diff.open',
    {
      path: repo.path,
      engine: 'plugin',
      ...input,
    },
    { label: t('lblDiff') },
  );
  if (r && !r.opened) {
    dispatch({ type: 'notice', notice: openOutcomeNotice(r, repo.path, t) });
  }
};

export const openDiff = async (repo: RepoStatus, input: DiffTarget, engine: 'native' | 'plugin'): Promise<void> => {
  const r = await call('file.diff.open', { path: repo.path, engine, ...input }, { label: t('lblDiff') });
  if (r) {
    dispatch({ type: 'notice', notice: openOutcomeNotice(r, repo.path, t) });
  }
};

const reportOpen = async (pending: Promise<OpenOutcome | undefined>, repoPath: string): Promise<void> => {
  const r = await pending;
  if (r) {
    dispatch({ type: 'notice', notice: openOutcomeNotice(r, repoPath, t) });
  }
};

export const openFile = (repo: RepoStatus, f: FileRef): Promise<void> =>
  reportOpen(call('file.open', { repoPath: repo.path, file: f.path }, { label: t('lblOpenFile') }), repo.path);

export const revealFile = (repo: RepoStatus, f: FileRef): Promise<void> =>
  reportOpen(call('file.reveal', { repoPath: repo.path, file: f.path }, { label: t('lblReveal') }), repo.path);

export const revealInFinder = async (repo: RepoStatus, path: string): Promise<void> => {
  const file = path.replace(/\/$/, '');
  const r = await call('file.revealInFinder', { path: repo.path, file }, { label: t('lblRevealInFinder') });
  if (r && !r.ok) noticeError('lblRevealInFinder', r.error);
};

export const openRepo = (repo: RepoStatus): Promise<void> =>
  reportOpen(call('repo.open', { path: repo.path }, { label: t('lblOpenWorkspace') }), repo.path);

export const noticeError = (label: Key, error: string): void => {
  dispatch({ type: 'notice', notice: `${t(label)}: ${error}` });
};

export const sendToAgent = async (repo: RepoStatus, f: FileRef, anchor: HTMLElement): Promise<void> => {
  const r = await call('agents.targets', undefined, { label: t('lblSendToAgent') });
  if (!r) return;
  const choice = agentChoice(r);
  if (choice.kind === 'send') return sendPath(repo, f, choice.terminalId);
  if (choice.kind === 'menu') return showAgentMenu(anchor, r.agents, (a) => void sendPath(repo, f, a.terminalId));
  dispatch({ type: 'notice', notice: t(choice.key) });
};

const sendPath = async (repo: RepoStatus, f: FileRef, terminalId: string): Promise<void> => {
  const r = await call(
    'file.sendToAgent',
    { repoPath: repo.path, file: f.path, terminalId },
    { label: t('lblSendToAgent') },
  );
  if (r) {
    dispatch({ type: 'notice', notice: r.accepted ? '' : t('agentRejected') });
  }
};

export const isBookmarked = (repo: RepoStatus, path: string): boolean =>
  S.bookmarks[repo.path]?.includes(path) ?? false;

export const toggleBookmark = (repo: RepoStatus, path: string): void => {
  dispatch({ type: 'bookmark', repo: repo.path, path });
  void orca.storage.set(
    'bookmarks',
    Object.fromEntries(Object.entries(S.bookmarks).map(([repo, list]) => [repo, [...list]])),
  );
};
