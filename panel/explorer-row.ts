import { toggleRepoBookmark } from '../core/repo/bookmarks';
import { agentRef, type ExplorerFile } from '../core/repo/explorer';
import { type RepoStatus } from '../protocol/protocol';
import { t, S, render } from './state';
import { h, rowBtn } from './dom';
import { stCls, rowIcon, statusCode } from './file-icons';
import { openFile, revealFile, sendToAgent } from './actions';
import { entryMenu } from './entry-menu';

function setBookmark(repo: RepoStatus, path: string): void {
  S.bookmarks = toggleRepoBookmark(S.bookmarks, repo.path, path);
  void orca.storage.set(
    'bookmarks',
    Object.fromEntries(Object.entries(S.bookmarks).map(([repo, list]) => [repo, [...list]])),
  );
  render();
}

export function bookmarkBtn(repo: RepoStatus, path: string, cls: string): HTMLElement {
  const on = S.bookmarks[repo.path]?.includes(path) ?? false;
  return rowBtn('star', t(on ? 'tipUnbookmark' : 'tipBookmark'), () => setBookmark(repo, path), on ? 'bm-on' : cls);
}

export function explorerRow(repo: RepoStatus, f: ExplorerFile, withDir = false): HTMLElement {
  const cls = f.code ? stCls(f.code) : '';
  const i = f.path.lastIndexOf('/');
  const send: HTMLElement = rowBtn('send', t('tipSendToAgent'), () => void sendToAgent(repo, f, send), 'act-btn');
  return h(
    'div',
    {
      class: 'item',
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
      rowBtn('folder', t('tipReveal'), () => void revealFile(repo, f), 'act-btn'),
      bookmarkBtn(repo, f.path, 'act-btn'),
      f.code && statusCode(f.code),
    ),
    withDir && i >= 0 && h('div', { class: 'desc' }, f.path.slice(0, i)),
  );
}
