import { appendFile, lstat, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { OrcaWorkerApi } from 'orca/worker';

import type { OpenOutcome } from '../protocol/protocol';

import { parseLayout, parseSplitMinWidth, type DiffPayload } from '../core/diff/diff';
import { isStaleTmp, parseDiffTabs, previewName, previewsToPrune } from '../core/diff/preview';
import type { RepoDir } from '../core/git/types';

import { git } from './git';
import { io, fsIO, operationOptions } from './operations';
import { inWorkspace, type WsMatch } from './workspace';

const PREVIEW_DIR = '.repo-deck';

/** Adds `pattern` to `.git/info/exclude` (local only, never versioned) if missing. */
const excludeFromGit = async (gitDir: string, pattern: string): Promise<void> => {
  const file = join(gitDir, 'info', 'exclude');
  const current = await fsIO(() => readFile(file, 'utf8')).catch(() => '');
  if (current.split('\n').includes(pattern)) return;
  await fsIO(() => mkdir(join(gitDir, 'info'), { recursive: true }));
  await fsIO(() => appendFile(file, `${current && !current.endsWith('\n') ? '\n' : ''}${pattern}\n`));
};

/** Removes the `.gitdiff` files beyond the latest ones. */
const pruneOldPreviews = async (dir: string): Promise<void> => {
  const found: { path: string; mtime: number }[] = [];
  for (const f of await fsIO(() => readdir(dir))) {
    if (!f.endsWith('.gitdiff')) continue;
    const st = await fsIO(() => lstat(join(dir, f))).catch(() => undefined);
    if (st?.isFile() === true) found.push({ path: join(dir, f), mtime: st.mtimeMs });
  }
  for (const old of previewsToPrune(found)) await fsIO(() => rm(old.path, { force: true }));
};

type PreviewFile = {
  readonly path: RepoDir;
  readonly m: WsMatch;
  readonly name: string;
  readonly content: string;
};

/** Writes a file under the preview folder and opens it in the center tab of the repo's workspace. */
export const openPreviewFile = async (
  orca: OrcaWorkerApi,
  { path, m, name, content }: PreviewFile,
): Promise<OpenOutcome> => {
  const gitDir = (await git(path, ['rev-parse', '--path-format=absolute', '--git-common-dir'])).trim();
  // Outside `.git`: Orca's watcher ignores that folder, so a tab that is already open
  // would not see the rewrites. The folder is excluded from git via `.git/info/exclude`.
  const dir = join(path, PREVIEW_DIR);
  await excludeFromGit(gitDir, `/${PREVIEW_DIR}/`);
  // Untrusted repo: `.repo-deck` versioned as a symlink would point outside the repo.
  const dirStat = await fsIO(() => lstat(dir)).catch(() => undefined);
  if (dirStat && (dirStat.isSymbolicLink() || !dirStat.isDirectory()))
    return { opened: false, reason: 'preview-dir-unsafe' };
  if (!dirStat) await fsIO(() => mkdir(dir, { recursive: true }));
  for (const f of await fsIO(() => readdir(dir))) {
    const st = await fsIO(() => lstat(join(dir, f))).catch(() => undefined);
    if (st && isStaleTmp(f, Date.now() - st.mtimeMs)) await fsIO(() => rm(join(dir, f), { force: true }));
  }
  const file = join(dir, name);
  const fileStat = await fsIO(() => lstat(file)).catch(() => undefined);
  if (fileStat && !fileStat.isFile()) return { opened: false, reason: 'preview-dir-unsafe' };
  // Temporary file + rename: replaces the entry instead of following a possible symlink.
  const tmp = join(dir, `${name}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`);
  try {
    await fsIO(() => writeFile(tmp, content, { flag: 'wx' }));
    await fsIO(() => rename(tmp, file));
  } catch (e) {
    await fsIO(() => rm(tmp, { force: true }));
    throw e;
  }
  await pruneOldPreviews(dir).catch(() => undefined); // never fatal: the file is already written
  await io(() => orca.host.call('workspace.open', { workspaceId: m.ws.id }, operationOptions()));
  await io(() =>
    orca.host.call(
      'editor.open',
      {
        workspaceId: m.ws.id,
        path: inWorkspace(m, `${PREVIEW_DIR}/${name}`),
      },
      operationOptions(),
    ),
  );
  return { opened: true };
};

type Preview = {
  readonly path: RepoDir;
  readonly m: WsMatch;
  readonly payload: Omit<DiffPayload, 'layout' | 'splitMinWidth' | 'repoPath' | 'missing'>;
};

/** Writes the diff to the preview file and opens it. */
export const showPreview = async (orca: OrcaWorkerApi, { path, m, payload }: Preview): Promise<OpenOutcome> => {
  const name = previewName(basename(payload.file), parseDiffTabs(await orca.settings.get('diffTabs')));
  const layout = parseLayout(await orca.settings.get('diffLayout'));
  const splitMinWidth = parseSplitMinWidth(await orca.settings.get('diffSplitMinWidth'));
  const missing = (await fsIO(() => lstat(join(path, payload.file))).catch(() => undefined)) === undefined;
  const content = JSON.stringify({ ...payload, repoPath: path, missing, layout, splitMinWidth });
  return openPreviewFile(orca, { path, m, name, content });
};
