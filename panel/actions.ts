import { type FileGroup, type RepoStatus } from '../protocol/protocol';

import { type Key } from '../core/i18n/i18n';
import { agentChoice, openNote, openFailureKey } from '../core/panel/present';

import { showAgentMenu } from './menu';
import { call } from './rpc';
import { t, dispatch, render } from './state';

type DiffTarget = {
  readonly file: string;
  readonly group: FileGroup;
  readonly hash?: string;
  readonly origFile?: string;
};
type FileRef = { readonly path: string };
type OpenResult = { readonly opened: boolean };

/** Opens the diff in the workspace's center tab, titled `<file-name>.gitdiff` (reused for the same name). */
export const previewDiff = async (repo: RepoStatus, input: DiffTarget): Promise<void> => {
  render();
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
    dispatch({
      type: 'note',
      note: openNote({ opened: false, failure: openFailureKey(r.reason), path: repo.path }, t),
    });
    render();
  }
};

const reportOpen = async (pending: Promise<OpenResult | undefined>, repoPath: string): Promise<void> => {
  const r = await pending;
  if (r) {
    dispatch({ type: 'note', note: openNote({ opened: r.opened, failure: 'reasonNoWorkspace', path: repoPath }, t) });
    render();
  }
};

export const openFile = (repo: RepoStatus, f: FileRef): Promise<void> =>
  reportOpen(call('file.open', { repoPath: repo.path, file: f.path }, { label: t('lblOpenFile') }), repo.path);

export const revealFile = (repo: RepoStatus, f: FileRef): Promise<void> =>
  reportOpen(call('file.reveal', { repoPath: repo.path, file: f.path }, { label: t('lblReveal') }), repo.path);

export const openRepo = (repo: RepoStatus): Promise<void> =>
  reportOpen(call('repo.open', { path: repo.path }, { label: t('lblOpenWorkspace') }), repo.path);

export const noteError = (label: Key, error: string): void => {
  dispatch({ type: 'note', note: `${t(label)}: ${error}` });
};

export const sendToAgent = async (repo: RepoStatus, f: FileRef, anchor: HTMLElement): Promise<void> => {
  const r = await call('agents.targets', undefined, { label: t('lblSendToAgent') });
  if (!r) return;
  const choice = agentChoice(r);
  if (choice.kind === 'send') return sendPath(repo, f, choice.terminalId);
  if (choice.kind === 'menu') return showAgentMenu(anchor, r.agents, (a) => void sendPath(repo, f, a.terminalId));
  dispatch({ type: 'note', note: t(choice.key) });
  render();
};

const sendPath = async (repo: RepoStatus, f: FileRef, terminalId: string): Promise<void> => {
  const r = await call(
    'file.sendToAgent',
    { repoPath: repo.path, file: f.path, terminalId },
    { label: t('lblSendToAgent') },
  );
  if (r) {
    dispatch({ type: 'note', note: r.accepted ? '' : t('agentRejected') });
    render();
  }
};
