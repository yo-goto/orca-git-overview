import type { ChangedFile, ChangeGroup } from '../../protocol/protocol';

import type { Key } from '../i18n/i18n';
import { sortFiles, type SortKey } from '../panel/listquery';

export type ChangesLayout = 'split' | 'vscode';

const CHANGE_GROUP_ORDER: Readonly<Record<ChangeGroup, number>> = { conflict: 0, staged: 1, unstaged: 2, untracked: 3 };

/** The files the panel gets: by change group, at most `max` (tens of thousands of rows would block it). */
export const capChanges = (
  files: readonly ChangedFile[],
  max: number,
): { readonly files: readonly ChangedFile[]; readonly total: number } => {
  const sorted = [...files].sort((x, y) => CHANGE_GROUP_ORDER[x.changeGroup] - CHANGE_GROUP_ORDER[y.changeGroup]);
  return { files: sorted.slice(0, max), total: sorted.length };
};

type Section = { readonly key: string; readonly title: Key; readonly changeGroups: readonly ChangeGroup[] };

export type ChangeSection = { readonly key: string; readonly title: Key; readonly items: readonly ChangedFile[] };

export type Prompt = { readonly key: Key; readonly vars: Readonly<Record<string, string | number>> };

const SECTIONS: Readonly<Record<ChangesLayout, readonly Section[]>> = {
  split: [
    { key: 'conflict', title: 'changeGroupConflicts', changeGroups: ['conflict'] },
    { key: 'staged', title: 'changeGroupStaged', changeGroups: ['staged'] },
    { key: 'unstaged', title: 'changeGroupChanges', changeGroups: ['unstaged'] },
    { key: 'untracked', title: 'changeGroupUntracked', changeGroups: ['untracked'] },
  ],
  vscode: [
    { key: 'conflict', title: 'changeGroupConflicts', changeGroups: ['conflict'] },
    { key: 'staged', title: 'changeGroupStaged', changeGroups: ['staged'] },
    { key: 'unstaged', title: 'changeGroupChanges', changeGroups: ['unstaged', 'untracked'] },
  ],
};

export const changeSections = (
  files: readonly ChangedFile[],
  layout: ChangesLayout,
  sort: SortKey = 'path',
): readonly ChangeSection[] => {
  return SECTIONS[layout].flatMap(({ key, title, changeGroups }) => {
    const items = sortFiles(
      files.filter((f) => changeGroups.includes(f.changeGroup)),
      sort,
    );
    return items.length ? [{ key, title, items }] : [];
  });
};

export const hiddenStaged = (files: readonly ChangedFile[], shown: readonly ChangedFile[]): number => {
  const visible = new Set(shown);
  return files.filter((f) => f.changeGroup === 'staged' && !visible.has(f)).length;
};

export const stageRequest = (
  list: readonly ChangedFile[],
): {
  readonly op: 'stage' | 'unstage';
  readonly files: readonly string[];
} => {
  const op = list[0]?.changeGroup === 'staged' ? 'unstage' : 'stage';
  const files = list.flatMap((f) => (op === 'unstage' && f.origPath !== undefined ? [f.path, f.origPath] : [f.path]));
  return { op, files: [...new Set(files)] };
};

export const stageable = (files: readonly ChangedFile[]): readonly ChangedFile[] =>
  files.filter((f) => f.changeGroup !== 'conflict');

/** The changes of one path of the Explorer or Bookmarks: a folder ends with `/`. */
export const changesUnder = (files: readonly ChangedFile[], path: string): readonly ChangedFile[] =>
  files.filter((f) => (path.endsWith('/') ? f.path.startsWith(path) : f.path === path));

/** The change whose diff a file row opens: what is not staged yet wins over what is. */
export const diffTarget = (files: readonly ChangedFile[], path: string): ChangedFile | undefined => {
  const list = files.filter((f) => f.path === path);
  return list.find((f) => f.changeGroup !== 'staged') ?? list[0];
};

export const stageTargets = (
  files: readonly ChangedFile[],
  path: string,
): { readonly stage: readonly ChangedFile[]; readonly unstage: readonly ChangedFile[] } => {
  const list = stageable(changesUnder(files, path));
  return {
    stage: list.filter((f) => f.changeGroup !== 'staged'),
    unstage: list.filter((f) => f.changeGroup === 'staged'),
  };
};

export const stagedState = (files: readonly ChangedFile[], path: string): 'all' | 'some' | undefined => {
  const list = changesUnder(files, path);
  if (!list.some((f) => f.changeGroup === 'staged')) return undefined;
  return list.every((f) => f.changeGroup === 'staged') ? 'all' : 'some';
};

export const discardable = (f: ChangedFile): boolean => f.changeGroup === 'unstaged' || f.changeGroup === 'untracked';

export const discardPrompt = (f: ChangedFile): Key =>
  f.changeGroup === 'untracked' ? 'confirmDelete' : 'confirmDiscard';

export const discardRequests = (
  files: readonly ChangedFile[],
): readonly { readonly changeGroup: 'unstaged' | 'untracked'; readonly files: readonly string[] }[] => {
  return (['unstaged', 'untracked'] as const).flatMap((changeGroup) => {
    const list = files.filter((f) => f.changeGroup === changeGroup).map((f) => f.path);
    return list.length ? [{ changeGroup, files: [...new Set(list)] }] : [];
  });
};

export const discardDirPrompt = (files: readonly ChangedFile[], dir: string | undefined): readonly Prompt[] => {
  const list = files.filter(discardable);
  const untracked = list.filter((f) => f.changeGroup === 'untracked').length;
  const head: Prompt =
    dir === undefined
      ? { key: 'confirmDiscardAll', vars: { n: list.length } }
      : { key: 'confirmDiscardDir', vars: { n: list.length, dir } };
  return untracked ? [head, { key: 'confirmDeleteDir', vars: { n: untracked } }] : [head];
};

export const opensFile = (f: ChangedFile, clickOpens: boolean): boolean => clickOpens && f.statusLetter !== 'D';

export const hasHistory = (f: ChangedFile): boolean => f.changeGroup !== 'untracked';

type Selection = { readonly path: string; readonly changeGroup: ChangeGroup };

export const sameFile = (sel: Selection | undefined, f: Selection): boolean =>
  !!sel && sel.path === f.path && sel.changeGroup === f.changeGroup;

export const keepSelected = <S extends Selection>(sel: S | undefined, files: readonly ChangedFile[]): S | undefined =>
  files.some((f) => sameFile(sel, f)) ? sel : undefined;

type HistoryFile = { readonly file: string };

export const historyShown = (hist: HistoryFile | undefined, sel: Selection | undefined, f: Selection): boolean =>
  hist?.file === f.path && sameFile(sel, f);
