import { parseUnified, resolveMode, type DiffMode, type DiffPayload } from '../core/diff/diff';

import { FileDiff, canUseWASM } from '../../vendor/pierre-diffs.js';

import { hasRenderedView, markMode, renderDiff, type DocView } from './diff';

let drawn: FileDiff | undefined;
let observer: ResizeObserver | undefined;
let chosen: DiffMode | undefined;
// Kept like the chosen mode: it stays for the next document of the tab.
let chosenView: DocView = 'text';

const isDark = (): boolean => {
  const rgb = getComputedStyle(document.body).backgroundColor.match(/\d+(\.\d+)?/g);
  if (!rgb) return matchMedia('(prefers-color-scheme: dark)').matches;
  const [r = 0, g = 0, b = 0] = rgb.map(Number);
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
};

/** Stops the drawn diff from redrawing into its root, before something else is shown there. */
export const disposeDiff = (): void => {
  drawn?.cleanUp();
  drawn = undefined;
  observer?.disconnect();
};

export const renderWithPierre = (root: HTMLElement, p: DiffPayload, onOpenFile?: () => Promise<string>): void => {
  disposeDiff();
  const pick = (): DiffMode => chosen ?? resolveMode(p.layout ?? 'split', root.clientWidth, p.splitMinWidth);
  let mode = pick();
  const current: DocView = p.truncated === true ? 'text' : chosenView;
  const onView = (next: DocView): void => {
    chosenView = next;
    renderWithPierre(root, p, onOpenFile);
  };
  const view = hasRenderedView(p) ? { current, onView } : undefined;
  let apply = (next: DiffMode): void => renderDiff(root, p, { mode: next, onMode: choose, onOpenFile, view });
  const update = (): void => {
    const next = pick();
    if (next === mode) return;
    mode = next;
    apply(next);
  };
  const choose = (next: DiffMode): void => {
    chosen = next;
    update();
  };
  observer = new ResizeObserver(update);
  observer.observe(root);
  apply(mode);
  if (view?.current === 'rendered') {
    // Only the layout follows the width, so that the opened folds stay open.
    apply = (next) => void root.querySelector('.md-doc')?.classList.toggle('stacked', next === 'unified');
    apply(mode);
    return;
  }
  if (!canUseWASM()) return;
  const { rows, binary } = parseUnified(p.diff);
  const table = root.querySelector('table');
  if (binary || !table) return;
  table.remove();
  const contents = (side: 'old' | 'new') =>
    rows
      .filter((r) => r[`${side}No`] !== undefined)
      .map((r) => r[`${side}Text`] + '\n')
      .join('');
  const host = document.createElement('div');
  root.append(host);
  const oldFile = { name: p.file, contents: contents('old') };
  const newFile = { name: p.file, contents: contents('new') };
  let colored = false;
  const options = {
    theme: { dark: 'github-dark-default', light: 'github-light-default' },
    themeType: isDark() ? 'dark' : 'light',
    diffStyle: mode,
    preferredHighlighter: 'highlights',
    overflow: 'wrap',
    lineDiffType: 'word-alt',
    disableFileHeader: true,
    onPostRender: () => {
      if (colored) return;
      colored = true;
      requestAnimationFrame(() =>
        setTimeout(() => {
          if (drawn === instance) instance.render({ oldFile, newFile });
        }),
      );
    },
  } as const;
  const instance: FileDiff = new FileDiff(options);
  drawn = instance;
  apply = (next) => {
    markMode(root, next);
    instance.setOptions({ ...options, diffStyle: next });
    instance.rerender();
  };
  instance.render({
    oldFile: { ...oldFile, lang: 'text' },
    newFile: { ...newFile, lang: 'text' },
    containerWrapper: host,
  });
};
