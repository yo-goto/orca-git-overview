export type NewKind = 'file' | 'dir';
export type NameProblem = 'empty' | 'invalid' | 'git';

// oxfmt-ignore
export type NewPath =
  | { readonly ok: true; readonly path: string }
  | { readonly ok: false; readonly problem: NameProblem };

export const targetDir = (path: string): string =>
  path.endsWith('/') ? path : path.slice(0, path.lastIndexOf('/') + 1);

export const entryKind = (name: string, chosen: NewKind): NewKind => (name.trim().endsWith('/') ? 'dir' : chosen);

export const newEntryPath = (dir: string, name: string): NewPath => {
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, problem: 'empty' };
  const parts = `${dir}${trimmed.replace(/\/$/, '')}`.split('/');
  if (trimmed.startsWith('/') || /[\\\0]/.test(trimmed) || parts.some((p) => p === '' || p === '.' || p === '..'))
    return { ok: false, problem: 'invalid' };
  if (parts.some((p) => p.toLowerCase() === '.git')) return { ok: false, problem: 'git' };
  return { ok: true, path: parts.join('/') };
};
