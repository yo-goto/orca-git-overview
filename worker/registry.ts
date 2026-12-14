import { realpath } from 'node:fs/promises';
import { basename, isAbsolute } from 'node:path';
import type { PluginRequests } from 'orca';
import type { PluginRequestInput, PluginRequestOutput } from 'orca/host';
import type { OrcaWorkerApi, PanelRequestContext } from 'orca/worker';

import type { RepoStatus } from '../protocol/protocol';
import { TRUST_SCOPES } from '../protocol/trust';

import { matchingRevocation, sameRevocation, type Revocation, type TrustScope } from '../core/git/revocation';
import type { RepoDir } from '../core/git/types';
import { isRecord } from '../core/unknown';

import { bindOperation, checkOperation, createOperations, io } from './operations';
import {
  discover,
  gitDirs,
  readRevocations,
  repoStatus,
  revocationFor,
  worktreeCandidates,
  type Discovery,
} from './scan';

export type Scan = Omit<Discovery, 'repos'> & { repos: RepoStatus[] };

type Handle = <K extends keyof PluginRequests>(
  name: K,
  handler: (
    input: PluginRequestInput<K>,
    context: PanelRequestContext,
  ) => PluginRequestOutput<K> | Promise<PluginRequestOutput<K>>,
) => void;

export type Registry = {
  readonly assertRepo: (path: string) => Promise<RepoDir>;
  readonly scan: () => Promise<Scan>;
  readonly reread: (path: RepoDir) => Promise<{ status: RepoStatus; repos: RepoStatus[] }>;
  readonly handle: Handle;
  readonly mutate: <T>(action: () => Promise<T>) => Promise<T>;
  readonly revoke: (path: string, scope: TrustScope) => Promise<string[]>;
  readonly restore: (rule: Revocation) => Promise<void>;
};

export const createRegistry = (orca: OrcaWorkerApi): Registry => {
  const known = new Map<string, RepoDir>();
  const operations = createOperations();
  let changes: Promise<unknown> = Promise.resolve();
  let lastScan: RepoStatus[] = [];
  const mutate = <T>(action: () => Promise<T>): Promise<T> => {
    const next = changes.catch(() => undefined).then(action);
    changes = next;
    return next;
  };
  const remember = (repos: Discovery['repos']): void => {
    checkOperation();
    known.clear();
    for (const r of repos) known.set(r.path, r.path);
  };
  const assertRepo = async (path: string): Promise<RepoDir> => {
    if (typeof path !== 'string' || !isAbsolute(path)) throw new Error('invalid repository');
    const real = await io(() => realpath(path));
    bindOperation(real);
    const rules = await readRevocations(orca);
    if (matchingRevocation(rules, real)) throw new Error('repository trust revoked');
    if (!known.has(path)) {
      const found = await discover(orca);
      remember(found.repos);
      if (found.skipped.some((r) => r.path === path && r.reason === 'trust-revoked'))
        throw new Error('repository trust revoked');
    }
    checkOperation();
    const repo = known.get(path);
    if (repo === undefined) throw new Error('invalid repository');
    if (await revocationFor(real, rules)) throw new Error('repository trust revoked');
    checkOperation();
    return repo;
  };

  const scan = async (): Promise<Scan> => {
    await changes.catch(() => undefined);
    checkOperation();
    return operations.run(undefined, async () => {
      const d = await discover(orca);
      const repos = await Promise.all(d.repos.map(repoStatus));
      checkOperation();
      remember(d.repos);
      lastScan = repos;
      return { ...d, repos };
    });
  };

  const reread = async (path: RepoDir): Promise<{ status: RepoStatus; repos: RepoStatus[] }> => {
    const status = await repoStatus({ name: lastScan.find((r) => r.path === path)?.name ?? basename(path), path });
    checkOperation();
    lastScan = lastScan.map((r) => (r.path === path ? status : r));
    return { status, repos: lastScan };
  };

  const handle: Handle = (name, handler) => {
    orca.panels.handle(name, async (input, context) => {
      if (name === 'trust.revoke' || name === 'trust.add') return handler(input, context);
      await changes.catch(() => undefined);
      const path = isRecord(input)
        ? typeof input.path === 'string'
          ? input.path
          : typeof input.repoPath === 'string'
            ? input.repoPath
            : undefined
        : undefined;
      return operations.run(path, async () => handler(input, context), context.signal);
    });
  };

  const saveRules = async (rules: readonly Revocation[], paths: readonly string[] = []): Promise<void> => {
    await orca.settings.set('revokedTrust', JSON.stringify(rules));
    known.clear();
    lastScan = [];
    orca.panels.post('trust.changed', { paths });
  };

  const revoke = async (path: string, scope: TrustScope): Promise<string[]> => {
    if (!TRUST_SCOPES.includes(scope)) throw new Error('invalid trust scope');
    const repo = await assertRepo(path);
    const real = await realpath(path);
    const dirs = await gitDirs(real);
    const commonDir = dirs?.at(-1);
    if (commonDir === undefined) throw new Error('unreadable git directory');
    const worktrees = (await worktreeCandidates(repo, true)).map((w) => w.path);
    const rule: Revocation =
      scope === 'repository' ? { scope, path: real, commonDir, worktrees } : { scope, path: real, worktrees };
    const rules = await readRevocations(orca);
    const paths = [...new Set([...operations.paths(), ...known.keys(), ...worktrees])];
    const affected = new Set(
      (await Promise.all(paths.map(async (p) => ((await revocationFor(p, [rule])) ? p : undefined)))).filter(
        (p) => p !== undefined,
      ),
    );
    await operations.abort((p) => affected.has(p));
    known.clear();
    await saveRules([...rules.filter((r) => !sameRevocation(r, rule)), rule], [...affected]);
    return [...affected];
  };

  const restore = async (rule: Revocation): Promise<void> => {
    const rules = await readRevocations(orca);
    if (!rules.some((r) => sameRevocation(r, rule))) throw new Error('trust revocation no longer exists');
    await operations.abort(() => true);
    await saveRules(rules.filter((r) => !sameRevocation(r, rule)));
  };

  return { assertRepo, scan, reread, handle, mutate, revoke, restore };
};
