import { err, ok, type Result } from '../result';

export type NewKind = 'file' | 'dir';
export type NameProblem = 'empty' | 'invalid' | 'git';

export const targetDir = (path: string): string =>
  path.endsWith('/') ? path : path.slice(0, path.lastIndexOf('/') + 1);

export const entryKind = (name: string, chosen: NewKind): NewKind => (name.trim().endsWith('/') ? 'dir' : chosen);

export const newEntryPath = (dir: string, name: string): Result<string, NameProblem> => {
  const trimmed = name.trim();
  if (!trimmed) return err('empty');
  const parts = `${dir}${trimmed.replace(/\/$/, '')}`.split('/');
  if (trimmed.startsWith('/') || /[\\\0]/.test(trimmed) || parts.some((p) => p === '' || p === '.' || p === '..'))
    return err('invalid');
  if (parts.some((p) => p.toLowerCase() === '.git')) return err('git');
  return ok(parts.join('/'));
};
