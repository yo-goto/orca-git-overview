export const MAX_PREVIEWS = 20;

const STALE_TMP_MS = 3_600_000;

const DIFF_TABS = ['per-file', 'single'] as const;

type DiffTabs = (typeof DIFF_TABS)[number];

export const parseDiffTabs = (v: unknown): DiffTabs => DIFF_TABS.find((x) => x === v) ?? 'per-file';

/**
 * Orca titles the tab with the preview's file name and reuses the tab of a path that is already open:
 * `per-file` names it after the viewed file, `single` keeps one name so that there is one tab.
 */
export const previewName = (fileName: string, tabs: DiffTabs): string =>
  `${tabs === 'single' ? 'preview' : fileName}.gitdiff`;

type PreviewFile = { readonly path: string; readonly mtime: number };

/** The previews to remove so that only the `MAX_PREVIEWS` most recently modified remain. */
export const previewsToPrune = <T extends PreviewFile>(found: readonly T[]): readonly T[] =>
  [...found].sort((a, b) => b.mtime - a.mtime).slice(MAX_PREVIEWS);

/** A temporary file left by a failed rename (antivirus on Windows, full disk). */
export const isStaleTmp = (name: string, ageMs: number): boolean =>
  (name.includes('.gitdiff.') || name.includes('.md.')) && name.endsWith('.tmp') && ageMs > STALE_TMP_MS;
