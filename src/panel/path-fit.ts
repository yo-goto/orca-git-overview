import { pathCandidates } from '../core/panel/pathfit';

import { S } from './state';

type Fit = {
  readonly label: HTMLElement;
  readonly path: string;
  readonly candidates: readonly string[];
};

const fits = new WeakMap<Element, Fit>();
let observer: ResizeObserver | undefined;

const refit = (box: Element): void => {
  const fit = fits.get(box);
  if (!fit || !box.isConnected) {
    observer?.unobserve(box);
    return;
  }
  // Not laid out, such as inside a closed pane: the observer calls again once it is.
  if (box.clientWidth === 0) return;
  const shown = fit.candidates.find((text) => {
    fit.label.textContent = text;
    return box.scrollWidth <= box.clientWidth;
  });
  delete fit.label.dataset.tip;
  if (shown === fit.path) fit.label.removeAttribute('title');
  else fit.label.title = fit.path;
};

type ShortenPath = {
  readonly path: string;
  /** The paths listed with it: none of them may come to read the same. */
  readonly peers: readonly string[];
  /** The element holding the text, when `box` has more in it, such as an icon. */
  readonly label?: HTMLElement;
};

/** Shortens the path, as the setting says, whenever the whole of it does not fit in `box`. */
export const shortenPath = (box: HTMLElement, { path, peers, label = box }: ShortenPath): void => {
  fits.set(box, { label, path, candidates: pathCandidates(path, peers, S.bookmarkPathDisplay) });
  observer ??= new ResizeObserver((entries) => {
    for (const entry of entries) refit(entry.target);
  });
  observer.observe(box);
};
