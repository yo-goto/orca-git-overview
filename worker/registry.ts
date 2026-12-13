import { basename, isAbsolute } from 'node:path';
import type { OrcaWorkerApi } from 'orca/worker';

import type { RepoStatus } from '../protocol/protocol';

import type { RepoDir } from '../core/git/types';

import { discover, repoStatus, type Discovery } from './scan';

export type Scan = Omit<Discovery, 'repos'> & { repos: RepoStatus[] };

export type Registry = {
  /** Throws unless the path is a repository the scan accepted. Pass the returned value to git. */
  readonly assertRepo: (path: string) => Promise<RepoDir>;
  readonly scan: () => Promise<Scan>;
  /** Reads one repository again and replaces it in the last scan. */
  readonly reread: (path: RepoDir) => Promise<{ status: RepoStatus; repos: RepoStatus[] }>;
};

export const createRegistry = (orca: OrcaWorkerApi): Registry => {
  // Known repos (children of the scanned folder): every handler rejects paths that are not part of them.
  const known = new Map<string, RepoDir>();
  const remember = (repos: Discovery['repos']): void => {
    known.clear();
    for (const r of repos) known.set(r.path, r.path);
  };
  const assertRepo = async (path: string): Promise<RepoDir> => {
    if (typeof path !== 'string' || !isAbsolute(path)) throw new Error('invalid repository');
    if (!known.has(path)) remember((await discover(orca)).repos);
    const repo = known.get(path);
    if (repo === undefined) throw new Error('invalid repository');
    return repo;
  };

  let lastScan: RepoStatus[] = [];
  const scan = async (): Promise<Scan> => {
    const d = await discover(orca);
    remember(d.repos);
    lastScan = await Promise.all(d.repos.map(repoStatus));
    return { ...d, repos: lastScan };
  };

  const reread = async (path: RepoDir): Promise<{ status: RepoStatus; repos: RepoStatus[] }> => {
    const status = await repoStatus({ name: lastScan.find((r) => r.path === path)?.name ?? basename(path), path });
    lastScan = lastScan.map((r) => (r.path === path ? status : r));
    return { status, repos: lastScan };
  };

  return { assertRepo, scan, reread };
};
