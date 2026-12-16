import { type ReadableRepo } from '../../protocol/protocol';

import { commitChoice, isCommitShortcut } from '../../core/panel/present';

import { noticeError } from '../actions';
import { confirmRow } from '../confirm';
import { type Child, h, iconBtn } from '../dom';
import { refreshRepo } from '../loaders';
import { call } from '../rpc';
import { t, S, dispatch, dispatchQuietly } from '../state';

const busy = (): boolean => S.committing || S.undoing;

const doCommit = async (repo: ReadableRepo): Promise<void> => {
  const choice = commitChoice({ staged: repo.staged, message: S.commitMsg.get(repo.path) ?? '', committing: busy() });
  if (choice.kind === 'busy') return;
  if (choice.kind === 'notice') {
    dispatch({ type: 'notice', notice: t(choice.key) });
    return;
  }
  dispatch({ type: 'committing', on: true });
  const r = await call(
    'repo.commit',
    { path: repo.path, message: choice.message },
    { label: t('lblCommit'), timeoutMs: 130_000 },
  );
  if (r && !r.ok) noticeError('lblCommit', r.error);
  else if (r) dispatch({ type: 'committed', repo: repo.path });
  await refreshRepo(repo.path);
  dispatch({ type: 'committing', on: false });
};

const toggleUndo = (repo: ReadableRepo): void => {
  dispatch({ type: 'undoAsk', repo: repo.path });
};

const doUndo = async (repo: ReadableRepo): Promise<void> => {
  if (busy()) return;
  dispatch({ type: 'undoing', on: true });
  const r = await call('repo.undoCommit', { path: repo.path }, { label: t('lblUndoCommit') });
  if (r && !r.ok) noticeError('lblUndoCommit', r.error);
  else if (r) dispatch({ type: 'undone', repo: repo.path, message: r.message });
  await refreshRepo(repo.path);
  dispatch({ type: 'undoing', on: false });
};

const viewUndoConfirm = (repo: ReadableRepo): Child => {
  if (S.undoAsk !== repo.path) return false;
  const { upstream, ahead, lastCommitSubject } = repo;
  const pushed = upstream !== undefined && upstream !== '' && ahead === 0;
  const lines = [
    t('undoAsk', { subject: lastCommitSubject }),
    t('undoDetail'),
    ...(pushed ? [t('undoPushed', { upstream })] : []),
  ];
  return confirmRow({
    text: lines.map((line) => h('span', { class: 'confirm-line' }, line)),
    label: t('lblUndoCommit'),
    onConfirm: () => void doUndo(repo),
    onCancel: () => toggleUndo(repo),
  });
};

const undoButton = (repo: ReadableRepo): HTMLElement => {
  const button = iconBtn({
    icon: 'undoCommit',
    title: t('tipUndoCommit'),
    onclick: () => toggleUndo(repo),
    expanded: S.undoAsk === repo.path,
  });
  button.toggleAttribute('disabled', busy());
  return button;
};

export const viewCommitBox = (repo: ReadableRepo, hidden: number): HTMLElement => {
  const nothing = repo.staged === 0;
  const box = h('textarea', {
    id: 'commit-msg',
    'data-key': 'commit-msg',
    class: 'commit-msg',
    rows: 2,
    placeholder: t('commitPlaceholder'),
    disabled: busy(),
    oninput: (e: Event) => {
      if (e.target instanceof HTMLTextAreaElement)
        dispatchQuietly({ type: 'commitMessage', repo: repo.path, text: e.target.value });
    },
    onkeydown: (e: KeyboardEvent) => {
      if (!isCommitShortcut(e)) return;
      e.preventDefault();
      void doCommit(repo);
    },
  });
  box.value = S.commitMsg.get(repo.path) ?? '';
  const prev = document.getElementById('commit-msg');
  if (prev !== null && prev.style.height !== '') dispatchQuietly({ type: 'commitHeight', height: prev.style.height });
  box.style.height = S.commitHeight;
  return h(
    'div',
    { class: 'stack commit-box' },
    box,
    h(
      'div',
      { class: 'hstack commit-actions' },
      h(
        'button',
        {
          class: 'btn primary',
          disabled: busy(),
          title: nothing ? t('tipCommitNothing') : undefined,
          onclick: () => void doCommit(repo),
        },
        S.committing ? t('commitRunning') : t('lblCommit'),
      ),
      undoButton(repo),
    ),
    hidden > 0 && h('div', { class: 'notice warn hidden-staged' }, t('hiddenStaged', { n: hidden })),
    viewUndoConfirm(repo),
  );
};
