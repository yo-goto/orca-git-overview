import { type RepoStatus, type WriteOutcome } from '../protocol/protocol';

import { type Key } from '../core/i18n/i18n';
import { changesUnder } from '../core/repo/changes';
import { entryKind, newEntryPath, targetDir, type NameProblem, type NewKind } from '../core/repo/newentry';

import { openFile } from './actions';
import { h, rowBtn } from './dom';
import { openFromAllBookmarks, refresh } from './loaders';
import { openPopup, type Popup } from './menu';
import { saveView, setPref } from './persist';
import { req } from './rpc';
import { t, msg, repoChanges, dispatch, S } from './state';

const PROBLEM: Record<NameProblem, Key> = { empty: 'nameEmpty', invalid: 'nameInvalid', git: 'nameGit' };

const menuButton = (label: string, onclick: () => void, cls = ''): HTMLElement =>
  h('button', { class: `menu-item ${cls}`, role: 'menuitem', onclick }, h('span', { class: 'menu-label' }, label));

const asDialog = (popup: Popup, label: string, ...children: HTMLElement[]): HTMLElement => {
  const err = h('div', { class: 'menu-err err-text', role: 'alert' });
  popup.menu.setAttribute('role', 'dialog');
  popup.menu.setAttribute('aria-label', label);
  popup.menu.replaceChildren(h('div', { class: 'menu-head' }, label), ...children, err);
  return err;
};

const send = async (popup: Popup, err: HTMLElement, request: () => Promise<WriteOutcome>): Promise<boolean> => {
  try {
    const r = await request();
    if (!r.ok) {
      err.textContent = r.error;
      return false;
    }
  } catch (e) {
    err.textContent = msg(e);
    return false;
  }
  popup.close();
  await refresh();
  return true;
};

type NewEntry = { readonly repo: RepoStatus; readonly dir: string; readonly label: string; readonly chosen: NewKind };

const askName = ({ repo, dir, label, chosen }: NewEntry, popup: Popup): void => {
  const input = h('input', {
    class: 'menu-input',
    'aria-label': label,
    placeholder: chosen === 'file' ? t('newEntryHint') : '',
    onkeydown: (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      const target = newEntryPath(dir, input.value);
      if (!target.ok) {
        err.textContent = t(PROBLEM[target.error]);
        return;
      }
      const file = target.value;
      const kind = entryKind(input.value, chosen);
      void send(popup, err, () => req('file.create', { path: repo.path, file, kind })).then(async (ok) => {
        if (ok && kind === 'file') await openFile(repo, { path: file });
      });
    },
  });
  const err = asDialog(popup, label, input);
  input.focus();
};

const askTrash = (repo: RepoStatus, path: string, popup: Popup): void => {
  const file = path.replace(/\/$/, '');
  const cancel = menuButton(t('cancel'), popup.close);
  const err = asDialog(
    popup,
    t('trashAsk', { path }),
    menuButton(
      t('trashConfirm'),
      () => void send(popup, err, () => req('file.trash', { path: repo.path, file })),
      'danger',
    ),
    cancel,
  );
  cancel.focus();
};

const showInChanges = (repo: RepoStatus, path: string): void => {
  setPref('tab', 'changes');
  if (S.allBookmarks) openFromAllBookmarks(repo.path);
  dispatch({ type: 'showInChanges', repo: repo.path, path });
  saveView();
};

const showChangesButton = (repo: RepoStatus, path: string, popup: () => Popup): HTMLElement | undefined => {
  if (changesUnder(repoChanges(repo.path), path).length === 0) return undefined;
  return menuButton(t('showInChanges'), () => {
    popup().close();
    showInChanges(repo, path);
  });
};

/** For a bookmark whose path is gone: there is nothing to create or delete, only its changes to show. */
export const missingMenu = (repo: RepoStatus, path: string): ((e: MouseEvent) => void) => {
  return (e) => {
    const item = showChangesButton(repo, path, () => popup);
    if (!item) return;
    e.preventDefault();
    e.stopPropagation();
    const back = e.currentTarget instanceof HTMLElement ? e.currentTarget : undefined;
    const popup: Popup = openPopup({ x: e.clientX, y: e.clientY, back }, path, [
      h('div', { class: 'menu-head' }, path),
      item,
    ]);
  };
};

export const entryMenu = (repo: RepoStatus, path: string): ((e: MouseEvent) => void) => {
  return (e) => {
    e.preventDefault();
    e.stopPropagation();
    const dir = targetDir(path);
    const where = dir || `${repo.name}/`;
    const back = e.currentTarget instanceof HTMLElement ? e.currentTarget : undefined;
    const create = (kind: NewKind): HTMLElement =>
      menuButton(t(kind === 'file' ? 'newFile' : 'newFolder'), () =>
        askName(
          { repo, dir, label: t(kind === 'file' ? 'newFileIn' : 'newFolderIn', { dir: where }), chosen: kind },
          popup,
        ),
      );
    const changes = showChangesButton(repo, path, () => popup);
    const popup: Popup = openPopup({ x: e.clientX, y: e.clientY, back }, where, [
      h('div', { class: 'menu-head' }, where),
      create('file'),
      create('dir'),
      ...(changes ? [h('div', { class: 'menu-sep', role: 'separator' }), changes] : []),
      ...(path
        ? [
            h('div', { class: 'menu-sep', role: 'separator' }),
            menuButton(t('delete'), () => askTrash(repo, path, popup), 'danger'),
          ]
        : []),
    ]);
  };
};

export const addEntryBtn = (repo: RepoStatus, dir: string): HTMLElement => {
  const label = t('newEntryIn', { dir });
  const b: HTMLElement = rowBtn(
    {
      icon: 'filePlus',
      title: t('tipAddEntry'),
      onclick: () => askName({ repo, dir, label, chosen: 'file' }, openPopup({ anchor: b }, label, [])),
    },
    'sum-btn',
  );
  return b;
};
