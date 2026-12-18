import type { RepoStatus } from '../../protocol/protocol';

import type { Key } from '../i18n/i18n';
import { emptyReason, folderGroupRepos, lastSegment, repoTree, shownRepos, type FolderGroup } from '../repo/repotree';
import { dirtyCount } from '../repo/summary';

import { matchesQuery } from './listquery';
import type { ListView } from './prefs';
import { noticeOpen, type SkippedNotice } from './skipped';

/** The search box the Repositories header opens. */
// oxfmt-ignore
export type RepoSearch =
  | { readonly type: 'closed' }
  | { readonly type: 'open'; readonly query: string };

/** The parts of the panel state that decide what the Repositories pane shows. */
export type ReposPaneState = SkippedNotice & {
  readonly repos: readonly RepoStatus[];
  readonly repoSearch: RepoSearch;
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
  | { readonly type: 'no-match'; readonly query: string }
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
  readonly searchOpen: boolean;
};

export type ReposPaneView = {
  readonly count: number;
  /** `undefined` while the pane is collapsed. */
  readonly actions: ReposActions | undefined;
  /** The text of the search box, `undefined` while there is no box to show. */
  readonly query: string | undefined;
  readonly body: ReposBody;
};

const matchesRepo = (r: RepoStatus, query: string): boolean =>
  matchesQuery(r.name, query) || (r.error === undefined && !r.detached && matchesQuery(r.branch, query));

type FolderContext = {
  readonly hidden: ReadonlySet<string>;
  /** While searching, folders have keys of their own: they start open, and what was closed stays closed. */
  readonly keyPrefix: 'r:' | 'rs:';
};

const folderGroupView = (g: FolderGroup, ctx: FolderContext): FolderGroupView => ({
  folders: g.folderGroups.map((sub): FolderView => {
    const all = folderGroupRepos(sub);
    const paths = all.map((r) => r.path);
    const allHidden = paths.every((p) => ctx.hidden.has(p));
    return {
      key: ctx.keyPrefix + sub.path,
      title: sub.name,
      count: all.length,
      dirty: all.filter((r) => !ctx.hidden.has(r.path) && dirtyCount(r) > 0).length,
      hide: {
        paths,
        hidden: allHidden,
        tip: allHidden ? 'tipUnhideFolderGroup' : 'tipHideFolderGroup',
        n: paths.length,
        folder: sub.path,
      },
      folderGroup: folderGroupView(sub, ctx),
    };
  }),
  repos: g.repos.map((n) => ({ repo: n.repo, nested: folderGroupView(n.nested, ctx) })),
});

/** The open notice has its own button: the empty list offers one only when nothing else does. */
const offersRootTrust = (s: ReposPaneState): boolean =>
  s.blocked !== '' || (s.repos.length === 0 && emptyReason(s) === 'noTrustedRepos' && !noticeOpen(s));

const queryOf = (s: ReposPaneState): string => (s.repoSearch.type === 'open' ? s.repoSearch.query.trim() : '');

const bodyOf = (s: ReposPaneState, listed: readonly RepoStatus[], shown: readonly RepoStatus[]): ReposBody => {
  if (listed.length === 0)
    return {
      type: 'empty',
      reason: emptyReason(s),
      root: s.root,
      trust: offersRootTrust(s) && s.root !== '' ? { path: s.root, name: lastSegment(s.root) } : undefined,
    };
  const query = queryOf(s);
  if (shown.length === 0) return { type: 'no-match', query };
  const ctx: FolderContext = { hidden: s.hidden, keyPrefix: query === '' ? 'r:' : 'rs:' };
  return s.repoView === 'tree'
    ? { type: 'tree', folderGroup: folderGroupView(repoTree(shown), ctx) }
    : { type: 'flat', repos: shown };
};

const actionsOf = (s: ReposPaneState): ReposActions => {
  const hiddenCount = s.repos.filter((r) => s.hidden.has(r.path)).length;
  return {
    skipped: s.skipped.length > 0 ? { count: s.skipped.length, open: noticeOpen(s) } : undefined,
    hidden: hiddenCount > 0 ? { count: hiddenCount, active: s.showHidden } : undefined,
    onlyDirty: s.onlyDirty,
    repoView: s.repoView,
    searchOpen: s.repoSearch.type === 'open',
  };
};

export const reposPaneView = (s: ReposPaneState, collapsed: boolean): ReposPaneView => {
  const listed = shownRepos(s.repos, s);
  const query = queryOf(s);
  const shown = query === '' ? listed : listed.filter((r) => matchesRepo(r, query));
  return {
    count: shown.length,
    actions: collapsed ? undefined : actionsOf(s),
    query: collapsed || s.repoSearch.type === 'closed' ? undefined : s.repoSearch.query,
    body: bodyOf(s, listed, shown),
  };
};
