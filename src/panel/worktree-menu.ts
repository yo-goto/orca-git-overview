import type { ReadableRepo } from '../protocol/protocol';

import { checkbox, h } from './dom';
import { refresh } from './loaders';
import type { Popup } from './menu';
import { req } from './rpc';
import { msg, t } from './state';

export const confirmRemoveWorktree = (repo: ReadableRepo, popup: Popup): void => {
  const branch = repo.detached ? undefined : repo.branch;
  let deleteBranch = false;
  popup.menu.setAttribute('role', 'dialog');
  popup.menu.setAttribute('aria-label', t('removeWorktreeTitle'));
  popup.menu.classList.add('menu-dialog');
  const err = h('div', { class: 'menu-err err-text', role: 'alert' });
  const cancel = h('button', { class: 'btn', onclick: popup.close }, t('cancel'));
  const submit = h(
    'button',
    {
      class: 'btn danger',
      onclick: () => {
        void send();
      },
    },
    t('removeWorktreeConfirm'),
  );
  const buttons = h('div', { class: 'hstack' }, cancel, submit);
  const kept = (reason: string): void => {
    const close = h('button', { class: 'btn', onclick: popup.close }, t('close'));
    buttons.replaceWith(
      h('div', { class: 'menu-explain', role: 'status' }, t('branchKept', { branch: branch ?? '', reason })),
      h('div', { class: 'hstack' }, close),
    );
    popup.reposition();
    close.focus();
  };
  const send = async (): Promise<void> => {
    submit.disabled = true;
    cancel.disabled = true;
    err.textContent = '';
    try {
      const result = await req('worktree.remove', { path: repo.path, deleteBranch }, 120_000);
      if (!result.ok) {
        err.textContent = result.error;
        return;
      }
      if (result.branch?.deleted === false) kept(result.branch.reason);
      else popup.close();
      await refresh();
    } catch (e) {
      err.textContent = msg(e);
    } finally {
      submit.disabled = false;
      cancel.disabled = false;
    }
  };
  popup.menu.replaceChildren(
    h('div', { class: 'menu-head' }, t('removeWorktreeTitle')),
    h('div', { class: 'menu-path mono' }, repo.path),
    ...(branch === undefined
      ? []
      : [
          h('div', { class: 'mono' }, branch),
          checkbox(t('removeWorktreeBranch', { branch }), false, (checked) => {
            deleteBranch = checked;
          }),
        ]),
    h('div', { class: 'menu-explain' }, t('removeWorktreeExplain')),
    buttons,
    err,
  );
  popup.reposition();
  cancel.focus();
};
