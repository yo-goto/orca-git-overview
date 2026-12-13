import { basename, isAbsolute } from 'node:path';
import type { OrcaWorkerApi } from 'orca/worker';

import type { RepoStatus } from '../protocol/protocol';

import { discover, repoStatus, type Discovery } from './scan';

export type Scan = Omit<Discovery, 'repos'> & { repos: RepoStatus[] };

export type Registry = {
  /** Throws unless the path is a repository the scan accepted. */
  readonly assertRepo: (path: string) => Promise<string>;
  readonly scan: () => Promise<Scan>;
  /** Reads one repository again and replaces it in the last scan. */
  readonly reread: (path: string) => Promise<{ status: RepoStatus; repos: RepoStatus[] }>;
};

export const createRegistry = (orca: OrcaWorkerApi): Registry => {
  // Known repos (children of the scanned folder): every handler rejects paths that are not part of them.
  const known = new Set<string>();
  const assertRepo = async (path: string): Promise<string> => {
    if (typeof path !== 'string' || !isAbsolute(path)) throw new Error('invalid repository');
    if (!known.has(path)) {
      const { repos } = await discover(orca);
      known.clear();
      for (const r of repos) known.add(r.path);
    }
    if (!known.has(path)) throw new Error('invalid repository');
    return path;
  };

  let lastScan: RepoStatus[] = [];
  const scan = async (): Promise<Scan> => {
    const d = await discover(orca);
    known.clear();
    for (const r of d.repos) known.add(r.path);
    lastScan = await Promise.all(d.repos.map(repoStatus));
    return { ...d, repos: lastScan };
  };

  const reread = async (path: string): Promise<{ status: RepoStatus; repos: RepoStatus[] }> => {
    const status = await repoStatus({ name: lastScan.find((r) => r.path === path)?.name ?? basename(path), path });
    lastScan = lastScan.map((r) => (r.path === path ? status : r));
    return { status, repos: lastScan };
  };

  return { assertRepo, scan, reread };
};
