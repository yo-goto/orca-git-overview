import { type ReadableRepo } from '../../protocol/protocol';

import { commitChoice, isCommitShortcut } from '../../core/panel/present';

import { noticeError } from '../actions';
import { h } from '../dom';
import { refreshRepo } from '../loaders';
import { call } from '../rpc';
import { t, S, dispatch, dispatchQuietly } from '../state';

const doCommit = async (repo: ReadableRepo): Promise<void> => {
  const choice = commitChoice({
    staged: repo.staged,
    message: S.commitMsg.get(repo.path) ?? '',
    committing: S.committing,
  });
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

export const viewCommitBox = (repo: ReadableRepo): HTMLElement => {
  const nothing = repo.staged === 0;
  const box = h('textarea', {
    id: 'commit-msg',
    class: 'commit-msg',
    rows: 2,
    placeholder: t('commitPlaceholder'),
    disabled: S.committing,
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
      'button',
      {
        class: 'btn primary',
        disabled: S.committing,
        title: nothing ? t('tipCommitNothing') : undefined,
        onclick: () => void doCommit(repo),
      },
      S.committing ? t('commitRunning') : t('lblCommit'),
    ),
  );
};
