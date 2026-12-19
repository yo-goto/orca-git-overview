import { type ChangedFile, type RepoStatus, type WriteOutcome } from '../protocol/protocol';

import { type Key } from '../core/i18n/i18n';
import { filterFiles } from '../core/panel/listquery';
import { changesUnder, diffTarget, stageTargets } from '../core/repo/changes';
import { entryKind, newEntryPath, targetDir, type NameProblem, type NewKind } from '../core/repo/newentry';

import {
  isBookmarked,
  openDiff,
  openFile,
  previewDiff,
  revealFile,
  revealInFinder,
  sendToAgent,
  toggleBookmark,
} from './actions';
import { h, rowBtn } from './dom';
import { openFromAllBookmarks, refresh } from './loaders';
import { openPopup, type Popup } from './menu';
import { saveView, setPref } from './persist';
import { closing, menuButton, openRowMenu, type MenuAction, type RowActions } from './row-menu';
import { req } from './rpc';
import { stageFiles } from './stage';
import { t, msg, repoChanges, dispatch, S } from './state';

const PROBLEM: Record<NameProblem, Key> = { empty: 'nameEmpty', invalid: 'nameInvalid', git: 'nameGit' };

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
  const cancel = menuButton({ label: t('cancel'), run: popup.close }, () => popup);
  const err = asDialog(
    popup,
    t('trashAsk', { path }),
    menuButton(
      {
        label: t('trashConfirm'),
        danger: true,
        run: () => void send(popup, err, () => req('file.trash', { path: repo.path, file })),
      },
      () => popup,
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

const showChangesAction = (repo: RepoStatus, path: string): MenuAction | undefined => {
  if (changesUnder(repoChanges(repo.path), path).length === 0) return undefined;
  return closing({ label: t('showInChanges') }, () => showInChanges(repo, path));
};

const diffActions = (repo: RepoStatus, path: string): RowActions => {
  const change = diffTarget(repoChanges(repo.path), path);
  if (!change) return {};
  const input = { file: change.path, changeGroup: change.changeGroup };
  return {
    diff: closing({ label: t('menuDiff'), title: t('tipShowDiff') }, () => void previewDiff(repo, input)),
    'native-diff': closing(
      { label: t('menuNativeDiff'), title: t('tipNativeDiff') },
      () => void openDiff(repo, input, 'native'),
    ),
  };
};

/** The stage and unstage items of a path, matching the buttons of its row: `query` narrows a folder. */
const stageActions = (repo: RepoStatus, path: string, query: string): RowActions => {
  const { stage, unstage } = stageTargets(filterFiles(repoChanges(repo.path), query), path);
  const folder = path.endsWith('/');
  const action = (list: readonly ChangedFile[], label: Key): MenuAction | undefined =>
    list.length === 0 ? undefined : closing({ label: t(label) }, () => void stageFiles(repo, list));
  return {
    stage: action(stage, folder ? 'menuStageFolder' : 'menuStage'),
    unstage: action(unstage, folder ? 'menuUnstageFolder' : 'menuUnstage'),
  };
};

export const finderAction = (repo: RepoStatus, path: string): MenuAction =>
  closing({ label: t('menuRevealInFinder') }, () => void revealInFinder(repo, path));

export const bookmarkAction = (repo: RepoStatus, path: string): MenuAction =>
  closing({ label: t(isBookmarked(repo, path) ? 'menuUnbookmark' : 'menuBookmark') }, () => toggleBookmark(repo, path));

const fileOnlyActions = (repo: RepoStatus, path: string, row: HTMLElement | undefined): RowActions => ({
  reveal: closing({ label: t('menuReveal'), title: t('tipReveal') }, () => void revealFile(repo, { path })),
  'send-to-agent':
    row &&
    closing({ label: t('menuSendToAgent'), title: t('tipSendToAgent') }, () => void sendToAgent(repo, { path }, row)),
});

/** For a bookmark whose path is gone: nothing to open, create or delete, only its changes and the star. */
export const missingMenu = (repo: RepoStatus, path: string): ((e: MouseEvent) => void) => {
  return (e) =>
    openRowMenu(e, path, {
      ...diffActions(repo, path),
      ...stageActions(repo, path, ''),
      'show-in-changes': showChangesAction(repo, path),
      bookmark: bookmarkAction(repo, path),
    });
};

/** What the menu of a folder offers beyond creating and deleting: the same as the buttons on its row. */
export type FolderActions = {
  /** Set where the row has stage buttons; holds the path search they act within. */
  readonly stageQuery?: string;
  /** Set where the row has a star. */
  readonly bookmark?: boolean;
};

/** The menu of a file (`path`), a folder (`path` ends with `/`) or the repository root (empty `path`). */
export const entryMenu = (repo: RepoStatus, path: string, folder: FolderActions = {}): ((e: MouseEvent) => void) => {
  return (e) => {
    const dir = targetDir(path);
    const where = dir || `${repo.name}/`;
    const row = e.currentTarget instanceof HTMLElement ? e.currentTarget : undefined;
    const isFile = path !== '' && !path.endsWith('/');
    const create = (kind: NewKind): MenuAction => ({
      label: t(kind === 'file' ? 'newFile' : 'newFolder'),
      run: (popup) =>
        askName(
          { repo, dir, label: t(kind === 'file' ? 'newFileIn' : 'newFolderIn', { dir: where }), chosen: kind },
          popup,
        ),
    });
    const stageQuery = isFile ? '' : folder.stageQuery;
    openRowMenu(e, where, {
      ...(isFile ? { ...diffActions(repo, path), ...fileOnlyActions(repo, path, row) } : {}),
      ...(stageQuery === undefined ? {} : stageActions(repo, path, stageQuery)),
      'reveal-in-finder': finderAction(repo, path),
      'show-in-changes': showChangesAction(repo, path),
      bookmark: isFile || folder.bookmark === true ? bookmarkAction(repo, path) : undefined,
      'new-file': create('file'),
      'new-folder': create('dir'),
      delete: path ? { label: t('delete'), danger: true, run: (popup) => askTrash(repo, path, popup) } : undefined,
    });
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
