import { type Branch, type RepoStatus } from '../../protocol/protocol';

import { isShownBranch } from '../../core/panel/present';

import { h, btn, muted } from '../dom';
import { remoteView } from '../file-list';
import { refresh, select } from '../loaders';
import { call } from '../rpc';
import { section } from '../section';
import { t, S, dispatch, render } from '../state';

const doSwitch = async (repo: RepoStatus, b: Branch): Promise<void> => {
  dispatch({ type: 'switchNote', note: { ok: true, message: t('switchRunning') } });
  render();
  const r = await call('Switch', 'repo.switch', {
    path: repo.path,
    branch: b.name,
    remote: b.remote,
  });
  dispatch({ type: 'switchNote', note: r });
  if (!r) return render();
  if (r.ok) {
    dispatch({ type: 'target', branch: undefined });
    await refresh();
    await select(repo.path);
    dispatch({ type: 'switchNote', note: r }); // select() restarts from zero and clears the note
  }
  render();
};

const branchItem = (b: Branch): HTMLElement => {
  const tg = S.target;
  const cur = isShownBranch(b, tg);
  return h(
    'div',
    {
      class: 'item' + (cur ? ' cur' : ''),
      onclick: () => {
        dispatch({ type: 'target', branch: b.current ? undefined : b });
        render();
      },
    },
    h('div', { class: 'title' }, b.name),
    h('div', { class: 'desc' }, [b.current ? t('current') : '', b.track].filter(Boolean).join(' · ')),
  );
};

export const viewBranches = (repo: RepoStatus): HTMLElement => {
  return remoteView(S.branches, (branches) => branchList(repo, branches));
};

const branchList = (repo: RepoStatus, branches: readonly Branch[]): HTMLElement => {
  const local = branches.filter((b) => !b.remote);
  const remote = branches.filter((b) => b.remote);
  const tg = S.target;
  return h(
    'div',
    { class: 'stack' },
    S.switchNote && h('div', { class: 'note ' + (S.switchNote.ok ? 'ok' : 'err') }, S.switchNote.message),
    tg &&
      h(
        'div',
        { class: 'row between confirm' },
        h('span', {}, t('switchTo', { name: tg.name })),
        h(
          'span',
          { class: 'row' },
          btn({ label: 'Switch', onclick: () => void doSwitch(repo, tg), cls: 'primary' }),
          btn({
            label: t('cancel'),
            onclick: () => {
              dispatch({ type: 'target', branch: undefined });
              render();
            },
          }),
        ),
      ),
    section('b:local', t('localBranches'), h('div', { class: 'list' }, ...local.map(branchItem)), true, local.length),
    section(
      'b:remote',
      t('remoteBranches'),
      h('div', { class: 'list' }, ...remote.map(branchItem)),
      false,
      remote.length,
    ),
    muted(t('remotesHint')),
  );
};
