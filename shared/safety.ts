
export function isInside(child: string, parent: string): boolean {
  const p = parent.replace(/[\\/]+$/, '');
  if (p === '') return child.startsWith('/');
  return child === p || child.startsWith(p + '/') || child.startsWith(p + '\\');
}

export const insideAny = (child: string, parents: string[]): boolean =>
  parents.some((p) => isInside(child, p));

export function parseTrustedDirs(raw: unknown, delimiter: string, home: string): string[] {
  if (typeof raw !== 'string') return [];
  const out: string[] = [];
  for (const part of raw.split('\n').flatMap((l) => l.split(delimiter))) {
    let p = part.trim();
    if (!p) continue;
    if (p === '~' || p.startsWith('~/')) p = home + p.slice(1);
    if (p.startsWith('/') || /^[A-Za-z]:[\\/]/.test(p)) out.push(p);
  }
  return out;
}

export function parseGitFile(content: string): string | null {
  const m = /^gitdir: *(.+?)\s*$/m.exec(content);
  return m ? m[1] : null;
}
