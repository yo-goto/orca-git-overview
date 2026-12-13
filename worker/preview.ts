import { appendFile, lstat, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { OrcaWorkerApi } from 'orca/worker';

import type { OpenOutcome } from '../protocol/protocol';

import { parseLayout, parseSplitMinWidth, type DiffPayload } from '../core/diff/diff';
import { isStaleTmp, previewsToPrune } from '../core/diff/preview';
import type { RepoDir } from '../core/git/types';

import { git } from './git';
import { inWorkspace, type WsMatch } from './workspace';

/**
 * Orca titles the tab with the file name: `<file-name>.gitdiff`, so the tab says which file is
 * being viewed. The same file name in the repo reuses (and updates) the tab; different files open different tabs.
 */
const previewName = (file: string): string => `${basename(file)}.gitdiff`;
const PREVIEW_DIR = '.repo-deck';

/** Adds `pattern` to `.git/info/exclude` (local only, never versioned) if missing. */
const excludeFromGit = async (gitDir: string, pattern: string): Promise<void> => {
  const file = join(gitDir, 'info', 'exclude');
  const current = await readFile(file, 'utf8').catch(() => '');
  if (current.split('\n').includes(pattern)) return;
  await mkdir(join(gitDir, 'info'), { recursive: true });
  await appendFile(file, `${current && !current.endsWith('\n') ? '\n' : ''}${pattern}\n`);
};

/** Removes the `.gitdiff` files beyond the latest ones. */
const pruneOldPreviews = async (dir: string): Promise<void> => {
  const found: { path: string; mtime: number }[] = [];
  for (const f of await readdir(dir)) {
    if (!f.endsWith('.gitdiff')) continue;
    const st = await lstat(join(dir, f)).catch(() => undefined);
    if (st?.isFile() === true) found.push({ path: join(dir, f), mtime: st.mtimeMs });
  }
  for (const old of previewsToPrune(found)) await rm(old.path, { force: true });
};

type Preview = {
  readonly path: RepoDir;
  readonly m: WsMatch;
  readonly payload: Omit<DiffPayload, 'layout' | 'splitMinWidth'>;
};

/** Writes the diff to the preview file and opens it in the center tab of the repo's workspace. */
export const showPreview = async (orca: OrcaWorkerApi, { path, m, payload }: Preview): Promise<OpenOutcome> => {
  const gitDir = (await git(path, ['rev-parse', '--path-format=absolute', '--git-common-dir'])).trim();
  // Outside `.git`: Orca's watcher ignores that folder, so a tab that is already open
  // would not see the rewrites. The folder is excluded from git via `.git/info/exclude`.
  const dir = join(path, PREVIEW_DIR);
  await excludeFromGit(gitDir, `/${PREVIEW_DIR}/`);
  // Untrusted repo: `.repo-deck` versioned as a symlink would point outside the repo.
  const dirStat = await lstat(dir).catch(() => undefined);
  if (dirStat && (dirStat.isSymbolicLink() || !dirStat.isDirectory()))
    return { opened: false, reason: 'preview-dir-unsafe' };
  if (!dirStat) await mkdir(dir, { recursive: true });
  for (const f of await readdir(dir)) {
    const st = await lstat(join(dir, f)).catch(() => undefined);
    if (st && isStaleTmp(f, Date.now() - st.mtimeMs)) await rm(join(dir, f), { force: true });
  }
  const name = previewName(payload.file);
  const file = join(dir, name);
  const fileStat = await lstat(file).catch(() => undefined);
  if (fileStat && !fileStat.isFile()) return { opened: false, reason: 'preview-dir-unsafe' };
  const layout = parseLayout(await orca.settings.get('diffLayout'));
  const splitMinWidth = parseSplitMinWidth(await orca.settings.get('diffSplitMinWidth'));
  // Temporary file + rename: replaces the entry instead of following a possible symlink.
  const tmp = join(dir, `${name}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`);
  try {
    await writeFile(tmp, JSON.stringify({ ...payload, layout, splitMinWidth }), { flag: 'wx' });
    await rename(tmp, file);
  } catch (e) {
    await rm(tmp, { force: true });
    throw e;
  }
  await pruneOldPreviews(dir).catch(() => undefined); // never fatal: the diff is already written
  await orca.host.call('workspace.open', { workspaceId: m.ws.id });
  await orca.host.call('editor.open', {
    workspaceId: m.ws.id,
    path: inWorkspace(m, `${PREVIEW_DIR}/${name}`),
  });
  return { opened: true };
};
