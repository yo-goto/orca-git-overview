import type { RepoStatus } from '../../protocol/protocol';

import type { Key } from '../i18n/i18n';
import { emptyReason, folderGroupRepos, lastSegment, repoTree, shownRepos, type FolderGroup } from '../repo/repotree';
import { dirtyCount } from '../repo/summary';

import type { ListView } from './prefs';
import { noticeOpen, type SkippedNotice } from './skipped';

/** The parts of the panel state that decide what the Repositories pane shows. */
export type ReposPaneState = SkippedNotice & {
  readonly repos: readonly RepoStatus[];
  readonly hidden: ReadonlySet<string>;
  readonly showHidden: boolean;
  readonly onlyDirty: boolean;
  readonly repoView: ListView;
  readonly blocked: string;
  readonly root: string;
  readonly source: string;
};

// oxfmt-ignore
export type FolderView = {
  readonly key: string;
  readonly title: string;
  /** Repos in the folder and below, hidden or not. */
  readonly count: number;
  /** Repos in the folder and below that are shown and have changes. */
  readonly dirty: number;
  readonly hide: {
    readonly paths: readonly string[];
    readonly hidden: boolean;
    readonly tip: Extract<Key, 'tipHideFolderGroup' | 'tipUnhideFolderGroup'>;
    readonly n: number;
    readonly folder: string;
  };
  readonly folderGroup: FolderGroupView;
};

export type FolderGroupView = {
  readonly folders: readonly FolderView[];
  readonly repos: readonly RepoNodeView[];
};

export type RepoNodeView = {
  readonly repo: RepoStatus;
  readonly nested: FolderGroupView;
};

/** The folder the pane offers to trust. */
export type RootTrust = { readonly path: string; readonly name: string };

// oxfmt-ignore
export type ReposBody =
  | { readonly type: 'flat'; readonly repos: readonly RepoStatus[] }
  | { readonly type: 'tree'; readonly folderGroup: FolderGroupView }
  | {
      readonly type: 'empty';
      readonly reason: ReturnType<typeof emptyReason>;
      readonly root: string;
      readonly trust: RootTrust | undefined;
    };

export type ReposActions = {
  readonly skipped: { readonly count: number; readonly open: boolean } | undefined;
  readonly hidden: { readonly count: number; readonly active: boolean } | undefined;
  readonly onlyDirty: boolean;
  readonly repoView: ListView;
};

export type ReposPaneView = {
  readonly count: number;
  /** `undefined` while the pane is collapsed. */
  readonly actions: ReposActions | undefined;
  readonly body: ReposBody;
};

const folderGroupView = (g: FolderGroup, hidden: ReadonlySet<string>): FolderGroupView => ({
  folders: g.folderGroups.map((sub): FolderView => {
    const all = folderGroupRepos(sub);
    const paths = all.map((r) => r.path);
    const allHidden = paths.every((p) => hidden.has(p));
    return {
      key: 'r:' + sub.path,
      title: sub.name,
      count: all.length,
      dirty: all.filter((r) => !hidden.has(r.path) && dirtyCount(r) > 0).length,
      hide: {
        paths,
        hidden: allHidden,
        tip: allHidden ? 'tipUnhideFolderGroup' : 'tipHideFolderGroup',
        n: paths.length,
        folder: sub.path,
      },
      folderGroup: folderGroupView(sub, hidden),
    };
  }),
  repos: g.repos.map((n) => ({ repo: n.repo, nested: folderGroupView(n.nested, hidden) })),
});

/** The open notice has its own button: the empty list offers one only when nothing else does. */
const offersRootTrust = (s: ReposPaneState): boolean =>
  s.blocked !== '' || (s.repos.length === 0 && emptyReason(s) === 'noTrustedRepos' && !noticeOpen(s));

const bodyOf = (s: ReposPaneState, shown: readonly RepoStatus[]): ReposBody => {
  if (shown.length === 0)
    return {
      type: 'empty',
      reason: emptyReason(s),
      root: s.root,
      trust: offersRootTrust(s) && s.root !== '' ? { path: s.root, name: lastSegment(s.root) } : undefined,
    };
  return s.repoView === 'tree'
    ? { type: 'tree', folderGroup: folderGroupView(repoTree(shown), s.hidden) }
    : { type: 'flat', repos: shown };
};

const actionsOf = (s: ReposPaneState): ReposActions => {
  const hiddenCount = s.repos.filter((r) => s.hidden.has(r.path)).length;
  return {
    skipped: s.skipped.length > 0 ? { count: s.skipped.length, open: noticeOpen(s) } : undefined,
    hidden: hiddenCount > 0 ? { count: hiddenCount, active: s.showHidden } : undefined,
    onlyDirty: s.onlyDirty,
    repoView: s.repoView,
  };
};

export const reposPaneView = (s: ReposPaneState, collapsed: boolean): ReposPaneView => {
  const shown = shownRepos(s.repos, s);
  return { count: shown.length, actions: collapsed ? undefined : actionsOf(s), body: bodyOf(s, shown) };
};
