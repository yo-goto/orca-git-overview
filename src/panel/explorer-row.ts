import { type RepoStatus } from '../protocol/protocol';

import { agentRef, type ExplorerFile } from '../core/repo/explorer';

import { openFile, revealFile, sendToAgent } from './actions';
import { h, rowBtn } from './dom';
import { entryMenu } from './entry-menu';
import { stCls, rowIcon, viewStatusLetter } from './file-icons';
import { pathStageBtns } from './stage';
import { t, S, dispatch } from './state';

const setBookmark = (repo: RepoStatus, path: string): void => {
  dispatch({ type: 'bookmark', repo: repo.path, path });
  void orca.storage.set(
    'bookmarks',
    Object.fromEntries(Object.entries(S.bookmarks).map(([repo, list]) => [repo, [...list]])),
  );
};

export const bookmarkBtn = (repo: RepoStatus, path: string, cls: string): HTMLElement => {
  const on = S.bookmarks[repo.path]?.includes(path) ?? false;
  return rowBtn(
    { icon: 'star', title: t(on ? 'tipUnbookmark' : 'tipBookmark'), onclick: () => setBookmark(repo, path) },
    on ? 'bm-on' : cls,
  );
};

export const explorerRow = (repo: RepoStatus, f: ExplorerFile, withDir = false): HTMLElement => {
  const cls = f.statusLetter !== undefined ? stCls(f.statusLetter) : '';
  const i = f.path.lastIndexOf('/');
  const send: HTMLElement = rowBtn(
    { icon: 'send', title: t('tipSendToAgent'), onclick: () => void sendToAgent(repo, f, send) },
    'act-btn',
  );
  return h(
    'div',
    {
      class: 'row',
      draggable: 'true',
      onclick: () => void openFile(repo, f),
      oncontextmenu: entryMenu(repo, f.path),
      ondragstart: (e: DragEvent) => {
        if (!e.dataTransfer) return;
        e.dataTransfer.setData('text/plain', agentRef(S.workspacePath, `${repo.path}/${f.path}`));
        e.dataTransfer.effectAllowed = 'copy';
      },
    },
    h(
      'div',
      { class: 'title frow' },
      rowIcon(f.path, cls),
      h('span', { class: `fname ${cls}` }, f.path.slice(i + 1)),
      send,
      rowBtn({ icon: 'folder', title: t('tipReveal'), onclick: () => void revealFile(repo, f) }, 'act-btn'),
      bookmarkBtn(repo, f.path, 'act-btn'),
      ...pathStageBtns(repo, f.path, { cls: 'act-btn' }),
      f.statusLetter !== undefined && viewStatusLetter(f.statusLetter),
    ),
    withDir && i >= 0 && h('div', { class: 'desc' }, f.path.slice(0, i)),
  );
};
