import { type Key } from '../shared/i18n';
import { newEntryPath, targetDir, type NameProblem, type NewKind } from '../shared/newentry';
import { type RepoStatus } from '../src/protocol';
import { t, msg } from './state';
import { h } from './dom';
import { openPopup, type Popup } from './menu';
import { req } from './rpc';
import { refresh } from './loaders';
import { openFile } from './actions';

const PROBLEM: Record<NameProblem, Key> = { empty: 'nameEmpty', invalid: 'nameInvalid', git: 'nameGit' };

async function create(repo: RepoStatus, path: string, kind: NewKind, popup: Popup, err: HTMLElement): Promise<void> {
  const show = (text: string): void => {
    err.textContent = text;
  };
  try {
    const r = await req('file.create', { path: repo.path, file: path, kind });
    if (r.error) return show(r.error);
  } catch (e) {
    return show(msg(e));
  }
  popup.close();
  await refresh();
  if (kind === 'file') await openFile(repo, { path });
}

function askName(repo: RepoStatus, dir: string, where: string, kind: NewKind, popup: Popup): void {
  const label = t(kind === 'file' ? 'newFileIn' : 'newFolderIn', { dir: where });
  const err = h('div', { class: 'menu-err err-text', role: 'alert' });
  const input = h('input', {
    class: 'menu-input',
    'aria-label': label,
    onkeydown: (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      const target = newEntryPath(dir, input.value);
      if (target.ok) void create(repo, target.path, kind, popup, err);
      else err.textContent = t(PROBLEM[target.problem]);
    },
  });
  popup.menu.setAttribute('role', 'dialog');
  popup.menu.setAttribute('aria-label', label);
  popup.menu.replaceChildren(h('div', { class: 'menu-head' }, label), input, err);
  input.focus();
}

export function createMenu(repo: RepoStatus, path: string): (e: MouseEvent) => void {
  return (e) => {
    e.preventDefault();
    e.stopPropagation();
    const dir = targetDir(path);
    const where = dir || `${repo.name}/`;
    const back = e.currentTarget instanceof HTMLElement ? e.currentTarget : null;
    const item = (kind: NewKind): HTMLElement =>
      h(
        'button',
        { class: 'menu-item', role: 'menuitem', onclick: () => askName(repo, dir, where, kind, popup) },
        h('span', { class: 'menu-label' }, t(kind === 'file' ? 'newFile' : 'newFolder')),
      );
    const popup = openPopup({ x: e.clientX, y: e.clientY, back }, where, [
      h('div', { class: 'menu-head' }, where),
      item('file'),
      item('dir'),
    ]);
  };
}
