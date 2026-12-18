import { lstat, readFile, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative } from 'node:path';
import type { OrcaWorkerApi } from 'orca/worker';

import type { DiffCandidate, TextDigest } from '../../protocol/protocol';

import { parseLayout, parseSplitMinWidth } from '../../core/diff/diff';
import { sameDigest, sizeCanMatch, textDigest } from '../../core/diff/match';
import { MAX_FILES } from '../../core/git/args';
import { parseFiles } from '../../core/git/parse';
import type { RepoDir } from '../../core/git/types';
import { capChanges, diffTarget } from '../../core/repo/changes';
import { isWithin } from '../../core/repo/workspace';

import { assertRel } from '../args';
import { git } from '../git';
import { checkOperation, fsIO } from '../operations';
import { assertInside } from '../paths';
import { discover, type Repo } from '../scan';
import { pickActive } from '../workspace';

import type { HandlerContext } from './context';

/** The scanned repos of the focused workspace; all of them when the focus cannot be told. */
const focusedRepos = async (orca: OrcaWorkerApi): Promise<readonly Repo[]> => {
  const { repos } = await discover(orca);
  const pick = await pickActive(orca).catch(() => undefined);
  if (pick?.kind !== 'found') return repos;
  const real = (path: string): Promise<string> => fsIO(() => realpath(path)).catch(() => path);
  const root = await real(pick.ws.path);
  const inside = await Promise.all(repos.map(async (r) => isWithin(relative(root, await real(r.path)), isAbsolute)));
  return repos.filter((_, i) => inside[i] === true);
};

const hasText = async (repo: RepoDir, file: string, wanted: TextDigest): Promise<boolean> => {
  const path = join(repo, assertRel(file));
  // A symlink or a deleted file is not the text in the editor.
  const stat = await fsIO(() => lstat(path));
  if (!stat.isFile() || !sizeCanMatch(stat.size, wanted.length)) return false;
  await assertInside(repo, file);
  return sameDigest(textDigest(await fsIO(() => readFile(path, 'utf8'))), wanted);
};

const matchesIn = async (repo: RepoDir, repoName: string, wanted: TextDigest): Promise<readonly DiffCandidate[]> => {
  const status = await git(repo, [
    '-c',
    'core.quotepath=false',
    'status',
    '--porcelain=v2',
    '--untracked-files=all',
    '--ignore-submodules=all',
  ]);
  const { files } = capChanges(parseFiles(status), MAX_FILES);
  const found: DiffCandidate[] = [];
  // One file at a time: a large change set must not be held in memory at once.
  for (const file of new Set(files.map((f) => f.path))) {
    checkOperation();
    const target = diffTarget(files, file);
    if (target && (await hasText(repo, file, wanted).catch(() => false)))
      found.push({ repoPath: repo, repoName, file, changeGroup: target.changeGroup });
  }
  return found;
};

export const registerFinding = ({ orca, registry }: HandlerContext): void => {
  registry.handle('file.diff.find', async ({ length, hash }) => {
    const candidates: DiffCandidate[] = [];
    for (const { path, name } of await focusedRepos(orca)) {
      // One unreadable or revoked repo does not hide the others.
      const found = await registry
        .assertRepo(path)
        .then((repo) => matchesIn(repo, name, { length, hash }))
        .catch(() => []);
      checkOperation();
      candidates.push(...found);
    }
    return {
      candidates,
      layout: parseLayout(await orca.settings.get('diffLayout')),
      splitMinWidth: parseSplitMinWidth(await orca.settings.get('diffSplitMinWidth')),
    };
  });
};
