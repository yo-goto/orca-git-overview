import { agentChoice, openNote, openFailureKey } from '../core/panel/present';
import { type FileGroup, type RepoStatus } from '../protocol/protocol';
import { type Key } from '../core/i18n/i18n';
import { call } from './rpc';
import { t, dispatch, render } from './state';
import { showAgentMenu } from './menu';

/** Apre il diff nel tab centrale del workspace, titolato `<nome-file>.gitdiff` (riusato per lo stesso nome). */
export const previewDiff = async (
  repo: RepoStatus,
  input: { file: string; group: FileGroup; hash?: string; origFile?: string },
): Promise<void> => {
  render();
  const r = await call(t('lblDiff'), 'file.diff.open', {
    path: repo.path,
    engine: 'plugin',
    ...input,
  });
  if (r && !r.opened) {
    dispatch({ type: 'note', note: openNote(false, openFailureKey(r.reason), repo.path, t) });
    render();
  }
};

const reportOpen = async (pending: Promise<{ opened: boolean } | undefined>, repoPath: string): Promise<void> => {
  const r = await pending;
  if (r) {
    dispatch({ type: 'note', note: openNote(r.opened, 'reasonNoWorkspace', repoPath, t) });
    render();
  }
};

export const openFile = (repo: RepoStatus, f: { path: string }): Promise<void> =>
  reportOpen(call(t('lblOpenFile'), 'file.open', { repoPath: repo.path, file: f.path }), repo.path);

export const revealFile = (repo: RepoStatus, f: { path: string }): Promise<void> =>
  reportOpen(call(t('lblReveal'), 'file.reveal', { repoPath: repo.path, file: f.path }), repo.path);

export const openRepo = (repo: RepoStatus): Promise<void> =>
  reportOpen(call(t('lblOpenWorkspace'), 'repo.open', { path: repo.path }), repo.path);

export const noteError = (label: Key, error: string): void => {
  dispatch({ type: 'note', note: `${t(label)}: ${error}` });
};

export const sendToAgent = async (repo: RepoStatus, f: { path: string }, anchor: HTMLElement): Promise<void> => {
  const r = await call(t('lblSendToAgent'), 'agents.targets', undefined);
  if (!r) return;
  const choice = agentChoice(r);
  if (choice.kind === 'send') return sendPath(repo, f, choice.terminalId);
  if (choice.kind === 'menu') return showAgentMenu(anchor, r.agents, (a) => void sendPath(repo, f, a.terminalId));
  dispatch({ type: 'note', note: t(choice.key) });
  render();
};

const sendPath = async (repo: RepoStatus, f: { path: string }, terminalId: string): Promise<void> => {
  const r = await call(t('lblSendToAgent'), 'file.sendToAgent', { repoPath: repo.path, file: f.path, terminalId });
  if (r) {
    dispatch({ type: 'note', note: r.accepted ? '' : t('agentRejected') });
    render();
  }
};
