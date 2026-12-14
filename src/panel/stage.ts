import { type ChangedFile, type RepoStatus } from '../protocol/protocol';

import { filterFiles } from '../core/panel/listquery';
import { bulkTip } from '../core/panel/present';
import { stageRequest, stageTargets } from '../core/repo/changes';

import { noticeError } from './actions';
import { rowBtn } from './dom';
import { refreshRepo } from './loaders';
import { call } from './rpc';
import { t, repoChanges } from './state';

export const stageFiles = async (repo: RepoStatus, list: readonly ChangedFile[]): Promise<void> => {
  const { op, files } = stageRequest(list);
  const r = await call('file.stage', { path: repo.path, files, op }, { label: t('lblStage') });
  if (r && !r.ok) noticeError('lblStage', r.error);
  await refreshRepo(repo.path);
};

type PathButtons = {
  readonly cls: 'act-btn' | 'sum-btn';
  /** The path search of the list: a folder then acts on the matching changes only, as in Changes. */
  readonly query?: string;
};

/** Stage and unstage for a file or a folder of the Explorer and Bookmarks. */
export const pathStageBtns = (repo: RepoStatus, path: string, { cls, query = '' }: PathButtons): HTMLElement[] => {
  const { stage, unstage } = stageTargets(filterFiles(repoChanges(repo.path), query), path);
  const folder = path.endsWith('/');
  const btn = (list: readonly ChangedFile[], staged: boolean): HTMLElement[] => {
    if (list.length === 0) return [];
    const tip = folder ? bulkTip(staged, 'folder') : staged ? 'tipUnstage' : 'tipStage';
    const onclick = (): void => void stageFiles(repo, list);
    return [rowBtn({ icon: staged ? 'minus' : 'plus', title: t(tip), onclick }, cls)];
  };
  return [...btn(stage, false), ...btn(unstage, true)];
};
