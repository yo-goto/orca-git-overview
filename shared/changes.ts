import type { ChangedFile, FileGroup } from '../protocol/protocol';
import type { Key } from './i18n';
import { sortFiles, type SortKey } from './listquery';

export type ChangesLayout = 'split' | 'vscode';

type Section = { key: string; title: Key; groups: FileGroup[] };

const SECTIONS: Record<ChangesLayout, Section[]> = {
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

export function changeSections(
  files: ChangedFile[],
  layout: ChangesLayout,
  sort: SortKey = 'path',
): { key: string; title: Key; items: ChangedFile[] }[] {
  return SECTIONS[layout].flatMap(({ key, title, groups }) => {
    const items = sortFiles(
      files.filter((f) => groups.includes(f.group)),
      sort,
    );
    return items.length ? [{ key, title, items }] : [];
  });
}

export function stageRequest(list: ChangedFile[]): { op: 'stage' | 'unstage'; files: string[] } {
  const op = list[0]?.group === 'staged' ? 'unstage' : 'stage';
  const files = list.flatMap((f) => (op === 'unstage' && f.origPath ? [f.path, f.origPath] : [f.path]));
  return { op, files: [...new Set(files)] };
}

export const stageable = (files: ChangedFile[]): ChangedFile[] => files.filter((f) => f.group !== 'conflict');

export const discardable = (f: ChangedFile): boolean => f.group === 'unstaged' || f.group === 'untracked';

export const discardPrompt = (f: ChangedFile): Key => (f.group === 'untracked' ? 'confirmDelete' : 'confirmDiscard');

export function discardRequests(files: ChangedFile[]): { group: 'unstaged' | 'untracked'; files: string[] }[] {
  return (['unstaged', 'untracked'] as const).flatMap((group) => {
    const list = files.filter((f) => f.group === group).map((f) => f.path);
    return list.length ? [{ group, files: [...new Set(list)] }] : [];
  });
}

export function discardDirPrompt(
  files: ChangedFile[],
  dir: string | null,
): { key: Key; vars: Record<string, string | number> }[] {
  const list = files.filter(discardable);
  const untracked = list.filter((f) => f.group === 'untracked').length;
  const head: { key: Key; vars: Record<string, string | number> } =
    dir === null
      ? { key: 'confirmDiscardAll', vars: { n: list.length } }
      : { key: 'confirmDiscardDir', vars: { n: list.length, dir } };
  return untracked ? [head, { key: 'confirmDeleteDir', vars: { n: untracked } }] : [head];
}

export const opensFile = (f: ChangedFile, clickOpens: boolean): boolean => clickOpens && f.code !== 'D';

export const hasHistory = (f: ChangedFile): boolean => f.group !== 'untracked';

type Selection = { path: string; group: FileGroup };

export const sameFile = (sel: Selection | null, f: Selection): boolean =>
  !!sel && sel.path === f.path && sel.group === f.group;

export const keepSelected = (sel: Selection | null, files: ChangedFile[]): Selection | null =>
  files.some((f) => sameFile(sel, f)) ? sel : null;

export const historyShown = (hist: { file: string } | null, sel: Selection | null, f: Selection): boolean =>
  hist?.file === f.path && sameFile(sel, f);
