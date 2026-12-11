import { type RepoStatus } from '../../protocol/protocol';

import { canCommit, isCommitShortcut } from '../../core/panel/present';

import { noteError } from '../actions';
import { h } from '../dom';
import { refresh } from '../loaders';
import { call } from '../rpc';
import { t, S, dispatch, render } from '../state';

const doCommit = async (repo: RepoStatus): Promise<void> => {
  const message = S.commitMsg.get(repo.path) ?? '';
  if (!message.trim()) {
    dispatch({ type: 'note', note: t('commitEmpty') });
    render();
    return;
  }
  dispatch({ type: 'committing', on: true });
  render();
  const r = await call('repo.commit', { path: repo.path, message }, { label: t('lblCommit'), timeoutMs: 130_000 });
  dispatch({ type: 'committing', on: false });
  if (r?.error !== undefined) noteError('lblCommit', r.error);
  else if (r) dispatch({ type: 'committed', repo: repo.path });
  await refresh();
};

export const viewCommitBox = (repo: RepoStatus): HTMLElement => {
  const nothing = repo.staged === 0;
  const box = h('textarea', {
    id: 'commit-msg',
    class: 'commit-msg',
    rows: 2,
    placeholder: t('commitPlaceholder'),
    disabled: S.committing,
    oninput: (e: Event) => {
      if (e.target instanceof HTMLTextAreaElement)
        dispatch({ type: 'commitMessage', repo: repo.path, text: e.target.value });
    },
    onkeydown: (e: KeyboardEvent) => {
      if (!isCommitShortcut(e)) return;
      e.preventDefault();
      if (canCommit(repo.staged, S.committing)) void doCommit(repo);
    },
  });
  box.value = S.commitMsg.get(repo.path) ?? '';
  const prev = document.getElementById('commit-msg');
  if (prev !== null && prev.style.height !== '') dispatch({ type: 'commitHeight', height: prev.style.height });
  box.style.height = S.commitHeight;
  return h(
    'div',
    { class: 'stack commit-box' },
    box,
    h(
      'button',
      {
        class: 'btn primary',
        disabled: !canCommit(repo.staged, S.committing),
        title: nothing ? t('tipCommitNothing') : undefined,
        onclick: () => void doCommit(repo),
      },
      S.committing ? t('commitRunning') : t('lblCommit'),
    ),
  );
};
