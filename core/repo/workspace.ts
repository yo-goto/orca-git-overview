import { only } from '../unknown';

/** Workspace come lo elenca `workspace.list` (solo i campi usati per riconoscere quello attivo). */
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
 * Riconosce il workspace attivo. `workspace.readContext` dà solo nome e branch: se più workspace
 * hanno la stessa coppia (es. due `develop` su `develop`) si usano le cartelle dei terminali del
 * workspace attivo (`terminalPaths`) per sceglierne uno; se non basta, si dichiara l'ambiguità
 * invece di prenderne uno a caso.
 */
export const byWorkspaceId = <T extends WsInfo>(list: readonly T[], id: string): T | undefined => {
  const exact = only(list.filter((w) => w.id === id));
  if (exact) return exact;
  const sep = id.indexOf('::');
  if (sep < 0) return undefined;
  const path = id.slice(sep + 2);
  return only(list.filter((w) => w.path === path));
};

export const pickWorkspace = <T extends WsInfo>(
  list: readonly T[],
  ctx: { readonly displayName: string; readonly branch: string | undefined; readonly workspaceId?: string },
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
  // un terminale può stare in una sottocartella: vince il workspace più profondo che lo contiene
  const containing = same.filter((w) => terminalPaths.some((p) => inside(p, w.path)));
  if (containing.length > 0) {
    const deepest = Math.max(...containing.map((w) => w.path.length));
    const best = only(containing.filter((w) => w.path.length === deepest));
    if (best) return { kind: 'found', ws: best };
  }
  return { kind: 'ambiguous', names: same.map((w) => w.path) };
};
