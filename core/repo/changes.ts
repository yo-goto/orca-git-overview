import type { ChangedFile, FileGroup } from '../../protocol/protocol';

import type { Key } from '../i18n/i18n';
import { sortFiles, type SortKey } from '../panel/listquery';

export type ChangesLayout = 'split' | 'vscode';

const GROUP_ORDER: Readonly<Record<FileGroup, number>> = { conflict: 0, staged: 1, unstaged: 2, untracked: 3 };

/** The files the panel gets: by group, at most `max` (tens of thousands of rows would block it). */
export const capChanges = (
  files: readonly ChangedFile[],
  max: number,
): { readonly files: readonly ChangedFile[]; readonly total: number } => {
  const sorted = [...files].sort((x, y) => GROUP_ORDER[x.group] - GROUP_ORDER[y.group]);
  return { files: sorted.slice(0, max), total: sorted.length };
};

type Section = { readonly key: string; readonly title: Key; readonly groups: readonly FileGroup[] };

export type ChangeSection = { readonly key: string; readonly title: Key; readonly items: readonly ChangedFile[] };

export type Prompt = { readonly key: Key; readonly vars: Readonly<Record<string, string | number>> };

const SECTIONS: Readonly<Record<ChangesLayout, readonly Section[]>> = {
  split: [
    { key: 'conflict', title: 'groupConflicts', groups: ['conflict'] },
    { key: 'staged', title: 'groupStaged', groups: ['staged'] },
    { key: 'unstaged', title: 'groupChanges', groups: ['unstaged'] },
    { key: 'untracked', title: 'groupUntracked', groups: ['untracked'] },
  ],
  vscode: [
    { key: 'conflict', title: 'groupConflicts', groups: ['conflict'] },
    { key: 'staged', title: 'groupStaged', groups: ['staged'] },
    { key: 'unstaged', title: 'groupChanges', groups: ['unstaged', 'untracked'] },
  ],
};

export const changeSections = (
  files: readonly ChangedFile[],
  layout: ChangesLayout,
  sort: SortKey = 'path',
): readonly ChangeSection[] => {
  return SECTIONS[layout].flatMap(({ key, title, groups }) => {
    const items = sortFiles(
      files.filter((f) => groups.includes(f.group)),
      sort,
    );
    return items.length ? [{ key, title, items }] : [];
  });
};

export const stageRequest = (
  list: readonly ChangedFile[],
): {
  readonly op: 'stage' | 'unstage';
  readonly files: readonly string[];
} => {
  const op = list[0]?.group === 'staged' ? 'unstage' : 'stage';
  const files = list.flatMap((f) => (op === 'unstage' && f.origPath !== undefined ? [f.path, f.origPath] : [f.path]));
  return { op, files: [...new Set(files)] };
};

export const stageable = (files: readonly ChangedFile[]): readonly ChangedFile[] =>
  files.filter((f) => f.group !== 'conflict');

export const discardable = (f: ChangedFile): boolean => f.group === 'unstaged' || f.group === 'untracked';

export const discardPrompt = (f: ChangedFile): Key => (f.group === 'untracked' ? 'confirmDelete' : 'confirmDiscard');

export const discardRequests = (
  files: readonly ChangedFile[],
): readonly { readonly group: 'unstaged' | 'untracked'; readonly files: readonly string[] }[] => {
  return (['unstaged', 'untracked'] as const).flatMap((group) => {
    const list = files.filter((f) => f.group === group).map((f) => f.path);
    return list.length ? [{ group, files: [...new Set(list)] }] : [];
  });
};

export const discardDirPrompt = (files: readonly ChangedFile[], dir: string | undefined): readonly Prompt[] => {
  const list = files.filter(discardable);
  const untracked = list.filter((f) => f.group === 'untracked').length;
  const head: Prompt =
    dir === undefined
      ? { key: 'confirmDiscardAll', vars: { n: list.length } }
      : { key: 'confirmDiscardDir', vars: { n: list.length, dir } };
  return untracked ? [head, { key: 'confirmDeleteDir', vars: { n: untracked } }] : [head];
};

export const opensFile = (f: ChangedFile, clickOpens: boolean): boolean => clickOpens && f.code !== 'D';

export const hasHistory = (f: ChangedFile): boolean => f.group !== 'untracked';

type Selection = { readonly path: string; readonly group: FileGroup };

export const sameFile = (sel: Selection | undefined, f: Selection): boolean =>
  !!sel && sel.path === f.path && sel.group === f.group;

export const keepSelected = <S extends Selection>(sel: S | undefined, files: readonly ChangedFile[]): S | undefined =>
  files.some((f) => sameFile(sel, f)) ? sel : undefined;

type HistoryFile = { readonly file: string };

export const historyShown = (hist: HistoryFile | undefined, sel: Selection | undefined, f: Selection): boolean =>
  hist?.file === f.path && sameFile(sel, f);
