import { only } from '../unknown';

/** Workspace as `workspace.list` lists it (only the fields used to recognize the active one). */
export type WsInfo = {
  readonly id?: string;
  readonly name: string;
  readonly path: string;
  readonly branch: string | undefined;
};

// oxfmt-ignore
export type WsPick<T extends WsInfo> =
  | { readonly kind: 'found'; readonly ws: T }
  | { readonly kind: 'none' }
  | { readonly kind: 'ambiguous'; readonly names: readonly string[] };

const inside = (child: string, parent: string): boolean =>
  child === parent || child.startsWith(parent.replace(/[\\/]+$/, '') + '/');

/**
 * Recognizes the active workspace. `workspace.readContext` gives only a name and a branch: if several workspaces
 * have the same pair (e.g. two `develop` on `develop`), the folders of the active workspace's terminals
 * (`terminalPaths`) are used to pick one; if that is not enough, the ambiguity is reported
 * instead of picking one at random.
 */
export const byWorkspaceId = <T extends WsInfo>(list: readonly T[], id: string): T | undefined => {
  const exact = only(list.filter((w) => w.id === id));
  if (exact) return exact;
  const sep = id.indexOf('::');
  if (sep < 0) return undefined;
  const path = id.slice(sep + 2);
  return only(list.filter((w) => w.path === path));
};

type WorkspaceContext = {
  readonly displayName: string;
  readonly branch: string | undefined;
  readonly workspaceId?: string;
};

export const pickWorkspace = <T extends WsInfo>(
  list: readonly T[],
  ctx: WorkspaceContext,
  terminalPaths: readonly string[],
): WsPick<T> => {
  const byId =
    ctx.workspaceId !== undefined && ctx.workspaceId !== '' ? byWorkspaceId(list, ctx.workspaceId) : undefined;
  if (byId) return { kind: 'found', ws: byId };
  const same = list.filter((w) => w.name === ctx.displayName && (w.branch ?? '') === (ctx.branch ?? ''));
  if (same.length === 0) return { kind: 'none' };
  const single = only(same);
  if (single) return { kind: 'found', ws: single };
  const exact = only(same.filter((w) => terminalPaths.includes(w.path)));
  if (exact) return { kind: 'found', ws: exact };
  // a terminal can be in a subfolder: the deepest workspace that contains it wins
  const containing = same.filter((w) => terminalPaths.some((p) => inside(p, w.path)));
  if (containing.length > 0) {
    const deepest = Math.max(...containing.map((w) => w.path.length));
    const best = only(containing.filter((w) => w.path.length === deepest));
    if (best) return { kind: 'found', ws: best };
  }
  return { kind: 'ambiguous', names: same.map((w) => w.path) };
};

type Relative = { readonly rel: string };

/** Whether a path relative to a folder stays inside it. `isAbsolute` is the platform's. */
export const isWithin = (rel: string, isAbsolute: (p: string) => boolean): boolean =>
  !rel.startsWith('..') && !isAbsolute(rel);

/** Among the folders, each with the target's path relative to it, the deepest one that contains the target. */
export const deepestContaining = <T extends Relative>(
  matches: readonly T[],
  isAbsolute: (p: string) => boolean,
): T | undefined =>
  matches
    .filter((m) => isWithin(m.rel, isAbsolute))
    .reduce<T | undefined>((best, m) => (best === undefined || m.rel.length < best.rel.length ? m : best), undefined);
