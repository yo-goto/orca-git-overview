import type { RepoStatus } from '../protocol/protocol';
import { TRUST_SCOPES, type Revocation, type TrustScope } from '../protocol/trust';

import type { Key } from '../core/i18n/i18n';

import { h, rowBtn } from './dom';
import { refresh, trustChanged } from './loaders';
import { openPopup, type Popup } from './menu';
import { req } from './rpc';
import { msg, t } from './state';
import { confirmRemoveWorktree } from './worktree-menu';

const SCOPE: Readonly<Record<TrustScope, Key>> = {
  repo: 'untrustRepo',
  tree: 'untrustTree',
  repository: 'untrustRepository',
};

type TrustDialog = {
  readonly path: string;
  readonly restore?: Revocation;
};

const confirmTrust = ({ path, restore }: TrustDialog, popup: Popup): void => {
  const title = t(restore ? 'trustAgain' : 'lblUntrust');
  popup.menu.setAttribute('role', 'dialog');
  popup.menu.setAttribute('aria-label', title);
  popup.menu.classList.add('menu-dialog');
  const scope = h(
    'select',
    { class: 'menu-input', 'aria-label': t('untrustScope') },
    ...TRUST_SCOPES.map((s) => h('option', { value: s }, t(SCOPE[s]))),
  );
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
    t(restore ? 'trustRestoreConfirm' : 'untrustConfirm'),
  );
  const send = async (): Promise<void> => {
    submit.disabled = true;
    cancel.disabled = true;
    err.textContent = '';
    try {
      if (restore) {
        const result = await req('trust.add', { path, restore });
        if (!result.ok) {
          err.textContent = result.error;
          return;
        }
      } else {
        const chosen = TRUST_SCOPES.find((s) => s === scope.value);
        if (chosen === undefined) return;
        const result = await req('trust.revoke', { path, scope: chosen }, 120_000);
        if (!result.ok) {
          err.textContent = result.error;
          return;
        }
        trustChanged(result.paths);
      }
      popup.close();
      await refresh();
    } catch (e) {
      err.textContent = msg(e);
    } finally {
      submit.disabled = false;
      cancel.disabled = false;
    }
  };
  popup.menu.replaceChildren(
    h('div', { class: 'menu-head' }, title),
    h('div', { class: 'menu-path mono' }, restore?.path ?? path),
    ...(restore ? [h('div', {}, t(SCOPE[restore.scope]))] : [scope]),
    h('div', { class: 'menu-explain' }, t(restore ? 'trustRestoreExplain' : 'untrustExplain')),
    h('div', { class: 'hstack' }, cancel, submit),
    err,
  );
  popup.reposition();
  cancel.focus();
};

export const repoTrustButton = (repo: RepoStatus): HTMLElement => {
  const button = rowBtn(
    {
      icon: 'more',
      title: t('repoActions'),
      onclick: () => {
        const popup = openPopup({ anchor: button }, t('repoActions'), []);
        popup.menu.append(
          ...(repo.error === undefined && repo.linkedWorktree
            ? [
                h(
                  'button',
                  { class: 'menu-item danger', role: 'menuitem', onclick: () => confirmRemoveWorktree(repo, popup) },
                  t('removeWorktree'),
                ),
              ]
            : []),
          h(
            'button',
            { class: 'menu-item danger', role: 'menuitem', onclick: () => confirmTrust({ path: repo.path }, popup) },
            t('lblUntrust'),
          ),
        );
        popup.reposition();
        popup.menu.querySelector('button')?.focus();
      },
    },
    'trust-menu-btn',
  );
  return button;
};

export const restoreTrustButton = (path: string, restore: Revocation): HTMLElement => {
  const button = h(
    'button',
    {
      class: 'btn trust-btn',
      onclick: () => confirmTrust({ path, restore }, openPopup({ anchor: button }, t('trustAgain'), [])),
    },
    t('trustAgain'),
  );
  return button;
};
