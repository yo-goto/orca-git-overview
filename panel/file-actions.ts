import { agentChoice, openNote, openFailureKey } from '../shared/present';
import { type FileGroup, type RepoStatus } from '../src/protocol';
import { call } from './rpc';
import { t, S, render } from './state';
import { showAgentMenu } from './menu';

/** Apre il diff nel tab centrale del workspace, titolato `<nome-file>.gitdiff` (riusato per lo stesso nome). */
export async function previewDiff(
  repo: RepoStatus,
  input: { file: string; group: FileGroup; hash?: string; origFile?: string },
): Promise<void> {
  render();
  const r = await call(t('lblDiff'), 'file.diff.open', {
    path: repo.path,
    engine: 'plugin',
    ...input,
  });
  if (r && !r.opened) {
    S.note = openNote(false, openFailureKey(r.reason), repo.path, t);
    render();
  }
}

export async function openFile(repo: RepoStatus, f: { path: string }): Promise<void> {
  const r = await call(t('lblOpenFile'), 'file.open', {
    repoPath: repo.path,
    file: f.path,
  });
  if (r) {
    S.note = openNote(r.opened, 'reasonNoWorkspace', repo.path, t);
    render();
  }
}

export async function revealFile(repo: RepoStatus, f: { path: string }): Promise<void> {
  const r = await call(t('lblReveal'), 'file.reveal', {
    repoPath: repo.path,
    file: f.path,
  });
  if (r) {
    S.note = openNote(r.opened, 'reasonNoWorkspace', repo.path, t);
    render();
  }
}

export async function sendToAgent(repo: RepoStatus, f: { path: string }, anchor: HTMLElement): Promise<void> {
  const r = await call(t('lblSendToAgent'), 'agents.targets', undefined);
  if (!r) return;
  const choice = agentChoice(r);
  if (choice.kind === 'send') return sendPath(repo, f, choice.terminalId);
  if (choice.kind === 'menu') return showAgentMenu(anchor, r.agents, (a) => void sendPath(repo, f, a.terminalId));
  S.note = t(choice.key);
  render();
}

export async function sendPath(repo: RepoStatus, f: { path: string }, terminalId: string): Promise<void> {
  const r = await call(t('lblSendToAgent'), 'file.sendToAgent', { repoPath: repo.path, file: f.path, terminalId });
  if (r) {
    S.note = r.accepted ? '' : t('agentRejected');
    render();
  }
}
