import { type Branch, type ChangedFile, type RepoStatus } from '../protocol/protocol';

import {
  activeRepos as activeOf,
  changedFiles as changedOf,
  initialState,
  knownBranches as branchesOf,
  selectedRepo as selectedOf,
  update,
  type Msg,
  type PanelState,
} from '../core/panel/model';
import { lastSegment } from '../core/repo/repotree';
import { errorMessage } from '../core/unknown';

export { GRAPH_PAGE, type FileTree, type GraphView } from '../core/panel/model';

export { t } from '../core/i18n/i18n';

/** Panel state: changed only with `dispatch`, which goes through `update`. */
export let S: PanelState = initialState;

export const dispatch = (m: Msg): void => {
  S = update(S, m);
};

export const msg = errorMessage;

export const changedFiles = (): readonly ChangedFile[] => changedOf(S);

export const knownBranches = (): readonly Branch[] => branchesOf(S);

export const activeRepos = (): readonly RepoStatus[] => activeOf(S);

export const selectedRepo = (): RepoStatus | undefined => selectedOf(S);

/** Name of the group folder shown (last segment of `root`). */
export const groupName = (): string => lastSegment(S.root);

let renderer = (): void => {};
export const render = (): void => renderer();
export const setRenderer = (next: () => void): void => {
  renderer = next;
};
