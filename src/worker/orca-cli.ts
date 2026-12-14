import { stat } from 'node:fs/promises';
import { delimiter, join } from 'node:path';

import type { ChangeGroup } from '../protocol/protocol';

import { isRecord } from '../core/unknown';

import { run } from './git';
import { fsIO } from './operations';

const ORCA_DIRS = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/Applications/Orca.app/Contents/Resources/bin'];

/** `orca` CLI: first the PATH folders, then the known install locations. Null if not found. */
const orcaBin = async (): Promise<string | undefined> => {
  const dirs = [...(process.env.PATH ?? '').split(delimiter).filter(Boolean), ...ORCA_DIRS];
  for (const d of dirs) {
    const b = join(d, process.platform === 'win32' ? 'orca.exe' : 'orca');
    try {
      await fsIO(() => stat(b));
      return b;
    } catch {
      /* next */
    }
  }
  return undefined;
};

/** Orca's native diff (tab of the repo's workspace, brought to the front). Null if not available. */
export const nativeDiff = async (
  repoPath: string,
  file: string,
  changeGroup: ChangeGroup,
): Promise<string | undefined> => {
  if (changeGroup === 'untracked' || file.startsWith('-')) return undefined;
  const bin = await orcaBin();
  if (bin === undefined) return undefined;
  const args = ['file', 'diff', '--path', file, '--worktree', `path:${repoPath}`, '--focus', '--json'];
  if (changeGroup === 'staged') args.push('--staged');
  try {
    const { stdout } = await run(bin, args, { timeout: 15_000 });
    const parsed: unknown = JSON.parse(stdout);
    return isRecord(parsed) && isRecord(parsed.result) && parsed.result.opened === true ? 'ok' : undefined;
  } catch {
    return undefined;
  }
};

export type TerminalRef = { readonly id: string };

/**
 * Folders of the active workspace's terminals, to tell same-named workspaces apart: the ids of
 * `readContext` are the same as in `orca terminal list`, which associates them with a `worktreePath`.
 * Empty list if the CLI is missing or fails (falls back to the declared ambiguity).
 */
export const terminalPaths = async (terminals: TerminalRef[]): Promise<string[]> => {
  if (terminals.length === 0) return [];
  const bin = await orcaBin();
  if (bin === undefined) return [];
  try {
    const { stdout } = await run(bin, ['terminal', 'list', '--json'], {
      timeout: 10_000,
    });
    const parsed: unknown = JSON.parse(stdout);
    const result = isRecord(parsed) ? parsed.result : undefined;
    const all: unknown[] = isRecord(result) && Array.isArray(result.terminals) ? result.terminals : [];
    const ids = new Set(terminals.map((t) => t.id));
    return all.flatMap((t) => {
      if (!isRecord(t) || typeof t.handle !== 'string' || !ids.has(t.handle)) return [];
      return typeof t.worktreePath === 'string' && t.worktreePath ? [t.worktreePath] : [];
    });
  } catch {
    return [];
  }
};
