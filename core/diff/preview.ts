export const MAX_PREVIEWS = 20;

const STALE_TMP_MS = 3_600_000;

type PreviewFile = { readonly path: string; readonly mtime: number };

/** The previews to remove so that only the `MAX_PREVIEWS` most recently modified remain. */
export const previewsToPrune = <T extends PreviewFile>(found: readonly T[]): readonly T[] =>
  [...found].sort((a, b) => b.mtime - a.mtime).slice(MAX_PREVIEWS);

/** A temporary file left by a failed rename (antivirus on Windows, full disk). */
export const isStaleTmp = (name: string, ageMs: number): boolean =>
  name.includes('.gitdiff.') && name.endsWith('.tmp') && ageMs > STALE_TMP_MS;
