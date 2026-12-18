import { type RepoStatus } from '../protocol/protocol';

import { diffTarget, stagedState } from '../core/repo/changes';
import { agentRef, type ExplorerFile } from '../core/repo/explorer';

import { isBookmarked, openFile, previewDiff, toggleBookmark } from './actions';
import { h, rowBtn } from './dom';
import { entryMenu } from './entry-menu';
import { stCls, rowIcon, viewStatusLetter } from './file-icons';
import { pathStageBtns } from './stage';
import { t, S, repoChanges } from './state';

export const bookmarkBtn = (repo: RepoStatus, path: string, cls: string): HTMLElement => {
  const on = isBookmarked(repo, path);
  return rowBtn(
    { icon: 'star', title: t(on ? 'tipUnbookmark' : 'tipBookmark'), onclick: () => toggleBookmark(repo, path) },
    on ? 'bm-on' : cls,
  );
};

/** The diff button of a path that has a change: none for a folder or an unchanged file. */
export const diffBtns = (repo: RepoStatus, path: string): HTMLElement[] => {
  const change = diffTarget(repoChanges(repo.path), path);
  if (!change) return [];
  const input = { file: change.path, changeGroup: change.changeGroup };
  return [rowBtn({ icon: 'diff', title: t('tipShowDiff'), onclick: () => void previewDiff(repo, input) }, 'act-btn')];
};

const stagedMark = (repo: string, path: string): HTMLElement | false => {
  const state = stagedState(repoChanges(repo), path);
  if (state === undefined) return false;
  const title = t(state === 'all' ? 'stagedAll' : 'stagedSome');
  return h('span', { class: `staged-mark ${state === 'all' ? 'st-ok' : 'partly'}`, title }, 'S');
};

export const explorerRow = (repo: RepoStatus, f: ExplorerFile, withDir = false): HTMLElement => {
  const cls = f.statusLetter !== undefined ? stCls(f.statusLetter) : '';
  const i = f.path.lastIndexOf('/');
  return h(
    'div',
    {
      class: 'row',
      'data-key': `file:${JSON.stringify([repo.path, f.path])}`,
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
      ...diffBtns(repo, f.path),
      bookmarkBtn(repo, f.path, 'act-btn'),
      ...pathStageBtns(repo, f.path, { cls: 'act-btn' }),
      stagedMark(repo.path, f.path),
      f.statusLetter !== undefined && viewStatusLetter(f.statusLetter),
    ),
    withDir && i >= 0 && h('div', { class: 'desc' }, f.path.slice(0, i)),
  );
};
