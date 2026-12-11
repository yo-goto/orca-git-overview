import { type RepoStatus } from '../protocol/protocol';

import { type Key } from '../core/i18n/i18n';
import { entryKind, newEntryPath, targetDir, type NameProblem, type NewKind } from '../core/repo/newentry';

import { openFile } from './actions';
import { h, rowBtn } from './dom';
import { refresh } from './loaders';
import { openPopup, type Popup } from './menu';
import { req } from './rpc';
import { t, msg } from './state';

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

type RequestResult = { readonly error?: string };

const send = async (popup: Popup, err: HTMLElement, request: () => Promise<RequestResult>): Promise<boolean> => {
  try {
    const r = await request();
    if (r.error !== undefined) {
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
        err.textContent = t(PROBLEM[target.problem]);
        return;
      }
      const file = target.path;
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
    const popup = openPopup({ x: e.clientX, y: e.clientY, back }, where, [
      h('div', { class: 'menu-head' }, where),
      create('file'),
      create('dir'),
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
