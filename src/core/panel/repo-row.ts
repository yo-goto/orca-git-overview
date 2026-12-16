import type { ReadableRepo, RepoStatus } from '../../protocol/protocol';

import type { Key } from '../i18n/i18n';
import { leafName, repoState, type RepoState } from '../repo/repotree';

import { repoCounts } from './present';

/** The parts of the panel state that decide how a row of the repositories pane looks. */
export type RepoRowContext = {
  readonly selected: string | undefined;
  readonly hidden: ReadonlySet<string>;
  readonly fetching: ReadonlySet<string>;
};

// oxfmt-ignore
export type RepoRowLead =
  | { readonly type: 'spinner'; readonly title: Key }
  | { readonly type: 'dot'; readonly state: RepoState };

// oxfmt-ignore
export type RepoRowStatusLine =
  | { readonly type: 'error'; readonly message: string }
  | {
      readonly type: 'status';
      /** `detached` stands for the translated word, otherwise the branch name. */
      readonly branch: { readonly type: 'detached' } | { readonly type: 'named'; readonly name: string };
      readonly counts: ReturnType<typeof repoCounts>;
      readonly noUpstream: boolean;
      readonly stash: number | undefined;
    };

export type RepoRowView = {
  readonly current: boolean;
  readonly hidden: boolean;
  readonly lead: RepoRowLead;
  readonly name: { readonly text: string; readonly title: string | undefined };
  readonly arrows: { readonly ahead: number; readonly behind: number; readonly upstream: string } | undefined;
  readonly hideTip: Extract<Key, 'tipHideRepo' | 'tipUnhideRepo'>;
  readonly statusLine: RepoRowStatusLine;
};

const arrowsOf = (r: RepoStatus): RepoRowView['arrows'] =>
  r.error === undefined && r.ahead + r.behind > 0
    ? { ahead: r.ahead, behind: r.behind, upstream: r.upstream ?? '' }
    : undefined;

const statusLineOf = (r: RepoStatus): RepoRowStatusLine =>
  r.error !== undefined ? { type: 'error', message: r.error.split('\n')[0] ?? '' } : statusLineOfReadable(r);

const statusLineOfReadable = (r: ReadableRepo): RepoRowStatusLine => ({
  type: 'status',
  branch: r.detached ? { type: 'detached' } : { type: 'named', name: r.branch },
  counts: repoCounts(r),
  noUpstream: r.upstream === undefined && !r.detached,
  stash: r.stash > 0 ? r.stash : undefined,
});

/** `tree`: the row sits under its folder, so it shows the last segment of the name. */
export const repoRowView = (r: RepoStatus, tree: boolean, ctx: RepoRowContext): RepoRowView => {
  const hidden = ctx.hidden.has(r.path);
  return {
    current: r.path === ctx.selected,
    hidden,
    lead: ctx.fetching.has(r.path) ? { type: 'spinner', title: 'fetchRunning' } : { type: 'dot', state: repoState(r) },
    name: tree ? { text: leafName(r), title: r.name } : { text: r.name, title: undefined },
    arrows: arrowsOf(r),
    hideTip: hidden ? 'tipUnhideRepo' : 'tipHideRepo',
    statusLine: statusLineOf(r),
  };
};
