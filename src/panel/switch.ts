import { type Branch, type RepoStatus } from '../protocol/protocol';

import { btn, h } from './dom';
import { refresh, select } from './loaders';
import { call } from './rpc';
import { t, S, dispatch } from './state';

const doSwitch = async (repo: RepoStatus, b: Branch): Promise<void> => {
  dispatch({ type: 'switchNotice', notice: { ok: true, message: t('switchRunning') } });
  const r = await call(
    'repo.switch',
    {
      path: repo.path,
      branch: b.name,
      remote: b.remote,
    },
    { label: 'Switch' },
  );
  dispatch({ type: 'switchNotice', notice: r });
  if (!r) return;
  if (r.ok) {
    dispatch({ type: 'target', branch: undefined });
    await refresh();
    await select(repo.path);
    dispatch({ type: 'switchNotice', notice: r }); // select() restarts from zero and clears the notice
  }
};

/** The result of the last switch and the question about the branch picked, above the list it was picked from. */
export const switchPrompt = (repo: RepoStatus): readonly HTMLElement[] => {
  const tg = S.target;
  return [
    ...(S.switchNotice
      ? [h('div', { class: 'notice ' + (S.switchNotice.ok ? 'ok' : 'err') }, S.switchNotice.message)]
      : []),
    ...(tg
      ? [
          h(
            'div',
            { class: 'hstack between confirm' },
            h('span', {}, t('switchTo', { name: tg.name })),
            h(
              'span',
              { class: 'hstack' },
              btn({ label: 'Switch', onclick: () => void doSwitch(repo, tg), cls: 'primary' }),
              btn({
                label: t('cancel'),
                onclick: () => {
                  dispatch({ type: 'target', branch: undefined });
                },
              }),
            ),
          ),
        ]
      : []),
  ];
};
