import { type Branch, type ChangedFile, type RepoStatus } from '../protocol/protocol';

import {
  activeRepos as activeOf,
  changedFiles as changedOf,
  initialState,
  knownBranches as branchesOf,
  repoChanges as repoChangesOf,
  selectedRepo as selectedOf,
  update,
  type Msg,
  type PanelState,
} from '../core/panel/model';
import { lastSegment } from '../core/repo/repotree';
import { errorMessage } from '../core/unknown';

export { GRAPH_PAGE, type FileTree, type GraphView } from '../core/panel/model';

export { t } from '../core/i18n/i18n';

/** Panel state: changed only with `dispatch` or `dispatchQuietly`, which go through `update`. */
export let S: PanelState = initialState;

/** Changes the state without drawing: for what the DOM already shows (typing, dragging, a native toggle) and for changes made while drawing. */
export const dispatchQuietly = (m: Msg): void => {
  S = update(S, m);
};

/** Changes the state; the panel is redrawn after the current task. */
export const dispatch = (m: Msg): void => {
  dispatchQuietly(m);
  render();
};

export const msg = errorMessage;

export const changedFiles = (): readonly ChangedFile[] => changedOf(S);

export const repoChanges = (repo: string): readonly ChangedFile[] => repoChangesOf(S, repo);

export const knownBranches = (): readonly Branch[] => branchesOf(S);

export const activeRepos = (): readonly RepoStatus[] => activeOf(S);

export const selectedRepo = (): RepoStatus | undefined => selectedOf(S);

/** Name of the root folder shown (last segment of `root`). */
export const rootName = (): string => lastSegment(S.root);

let renderer = (): void => {};
let scheduled = false;
/** Draws once after the current task, however many changes ask for it. */
export const render = (): void => {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    if (scheduled) renderNow();
  });
};
/** For a caller that needs the new elements right away, to focus one of them. */
export const renderNow = (): void => {
  scheduled = false;
  renderer();
};
export const setRenderer = (next: () => void): void => {
  renderer = next;
};
