// Riepilogo di un gruppo di repo: lo usano il pannello (barra in testa) e il worker (status bar).
import type { FetchResult, RepoStatus } from '../../protocol/protocol';
import type { Translate } from '../i18n/i18n';

export const dirtyCount = (r: RepoStatus): number => r.staged + r.unstaged + r.untracked + r.conflicts;

export type Summary = {
  readonly total: number;
  /** Repo con almeno una modifica locale. */
  readonly dirty: number;
  /** Repo con commit da scaricare (behind > 0). */
  readonly behind: number;
  /** Repo con commit da pubblicare (ahead > 0). */
  readonly ahead: number;
  /** Repo con conflitti in corso. */
  readonly conflicts: number;
  /** Repo che git non ha saputo leggere. */
  readonly errors: number;
  /** Branch distinti fra i repo leggibili (HEAD staccato conta come uno a parte): >1 = gruppo non allineato. */
  readonly branches: number;
};

export type BranchGroup = {
  readonly branch: string;
  readonly detached: boolean;
  readonly repos: readonly string[];
};

const groupKey = (r: RepoStatus): string => (r.detached ? '\0detached' : r.branch);

/** Repo leggibili raggruppati per branch (HEAD staccato in un gruppo a sé), il più numeroso prima. */
export const branchGroups = (repos: readonly RepoStatus[]): readonly BranchGroup[] => {
  const readable = repos.filter((r) => r.error === undefined);
  const groups = [...new Set(readable.map(groupKey))].flatMap((key) => {
    const members = readable.filter((r) => groupKey(r) === key);
    const [first] = members;
    return first ? [{ branch: first.branch, detached: first.detached, repos: members.map((r) => r.name) }] : [];
  });
  return [...groups].sort((a, b) => b.repos.length - a.repos.length || a.branch.localeCompare(b.branch));
};

/** Testo multilinea con l'esito del fetch di ogni repo: intestazione + una riga per repo. */
export const fetchReport = (results: readonly FetchResult[], tookMs: number, t: Translate): string => {
  const failed = results.filter((r) => r.error !== undefined);
  const head = failed.length
    ? t('fetchFailed', { n: failed.length, total: results.length })
    : t('fetchOk', { total: results.length, ms: tookMs });
  const lines = results.map((r) => (r.error !== undefined ? `✗ ${r.name}: ${r.error}` : `✓ ${r.name}`));
  return [head, ...lines].join('\n');
};

export const summarize = (repos: readonly RepoStatus[]): Summary => {
  const readable = repos.filter((r) => r.error === undefined);
  const count = (pred: (r: RepoStatus) => boolean): number => readable.filter(pred).length;
  return {
    total: repos.length,
    dirty: count((r) => dirtyCount(r) > 0),
    behind: count((r) => r.behind > 0),
    ahead: count((r) => r.ahead > 0),
    conflicts: count((r) => r.conflicts > 0),
    errors: repos.length - readable.length,
    branches: branchGroups(repos).length,
  };
};

export type Tone = 'neutral' | 'success' | 'warning' | 'danger';

/** Voce della status bar: testo breve (max 64 caratteri per Orca) e tono. */
export const statusBarState = (s: Summary, t: Translate): { readonly text: string; readonly tone: Tone } => {
  if (s.total === 0) return { text: t('sbNone'), tone: 'neutral' };
  const parts = [
    s.errors ? t('sbErrors', { n: s.errors }) : '',
    s.conflicts ? t('sbConflicts', { n: s.conflicts }) : '',
    s.dirty ? t('sbDirty', { n: s.dirty }) : '',
    s.behind ? t('sbBehind', { n: s.behind }) : '',
  ].filter(Boolean);
  if (parts.length === 0)
    return {
      text: s.total === 1 ? t('sbClean1') : t('sbClean', { n: s.total }),
      tone: 'success',
    };
  return {
    text: parts.join(' · ').slice(0, 64),
    tone: s.errors || s.conflicts ? 'danger' : 'warning',
  };
};
