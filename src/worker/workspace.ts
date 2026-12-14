import { isAbsolute, relative } from 'node:path';
import type { OrcaWorkerApi } from 'orca/worker';

import { deepestContaining, isWithin, pickWorkspace, type WsPick } from '../core/repo/workspace';

import { io, operationOptions } from './operations';
import { terminalPaths } from './orca-cli';

export type Ws = { id: string; kind: string; name: string; path: string; branch: string | undefined };
export type WsMatch = { ws: Ws; rel: string };

const listWorkspaces = async (orca: OrcaWorkerApi): Promise<Ws[]> =>
  (await io(() => orca.host.call('workspace.list', {}, operationOptions()))).workspaces.map((w) => ({
    id: w.id,
    kind: w.kind,
    name: w.name,
    path: w.path,
    branch: w.branch ?? undefined,
  }));

/** Recognizes the active workspace (name + branch, then terminals for same-named ones). */
export const pickActive = async (orca: OrcaWorkerApi): Promise<WsPick<Ws>> => {
  const ctx = await io(() => orca.host.call('workspace.readContext', {}, operationOptions()));
  const workspaces = await listWorkspaces(orca);
  if (!ctx) return { kind: 'none' };
  const pick = pickWorkspace(workspaces, ctx, []);
  return pick.kind === 'ambiguous' ? pickWorkspace(workspaces, ctx, await terminalPaths(ctx.terminals)) : pick;
};

/**
 * Workspace in which to open the repo's file: first the active one if it contains the repo (no
 * workspace switch: the user stays where they are), otherwise the one with the same path or the deepest
 * one that contains it.
 */
export const findWorkspace = async (orca: OrcaWorkerApi, path: string): Promise<WsMatch | undefined> => {
  const active = await pickActive(orca).catch(() => undefined);
  if (active?.kind === 'found') {
    const r = relative(active.ws.path, path);
    if (isWithin(r, isAbsolute)) return { ws: active.ws, rel: r };
  }
  const workspaces = await listWorkspaces(orca);
  return deepestContaining(
    workspaces.map((ws) => ({ ws, rel: relative(ws.path, path) })),
    isAbsolute,
  );
};

/** The repo's Orca workspace, brought to the front (editor.open alone opens the tab in the background). */
export const showWorkspace = async (orca: OrcaWorkerApi, path: string): Promise<WsMatch | undefined> => {
  const m = await findWorkspace(orca, path);
  if (m) await io(() => orca.host.call('workspace.open', { workspaceId: m.ws.id }, operationOptions()));
  return m;
};

/** `editor.open` wants paths relative to the workspace: prepends the repo's subfolder. */
export const inWorkspace = (m: WsMatch, file: string): string => (m.rel ? `${m.rel}/${file}` : file);
