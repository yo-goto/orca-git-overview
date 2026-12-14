import { dragPane, stepPane } from '../core/panel/place';

import { h } from './dom';
import { setPaneShare } from './persist';
import { t, S, dispatchQuietly } from './state';

const MIN_PANE = 80;

type Splitter = {
  /** The share it moves: that of the pane above it. */
  readonly pref: 'reposR' | 'paneR';
  readonly upper: HTMLElement;
  /** Height the share is taken of. */
  readonly total: () => number;
  /** Applies the current share to the panes. */
  readonly resize: () => void;
};

/** Draggable boundary between two panes; saves on release. */
export const splitter = ({ pref, upper, total, resize }: Splitter): HTMLElement => {
  const bar = h('div', {
    class: 'vsplit',
    title: t('tipSplitter'),
    role: 'separator',
    'aria-orientation': 'horizontal',
    tabindex: 0,
  });
  bar.addEventListener('keydown', (ev) => {
    const next = stepPane(S[pref], ev.key);
    if (next === undefined) return;
    ev.preventDefault();
    setPaneShare(pref, next);
    resize();
  });
  bar.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    bar.setPointerCapture(ev.pointerId);
    const y0 = ev.clientY;
    const start = upper.offsetHeight;
    const height = total();
    if (dragPane({ start, moved: 0, total: height, minPx: MIN_PANE }) === undefined) return;
    const move = (e: PointerEvent) => {
      const next = dragPane({ start, moved: e.clientY - y0, total: height, minPx: MIN_PANE });
      if (next === undefined) return;
      dispatchQuietly({ type: 'pref', values: { [pref]: next } });
      resize();
    };
    const end = () => {
      bar.removeEventListener('pointermove', move);
      bar.removeEventListener('pointerup', end);
      bar.removeEventListener('pointercancel', end);
      setPaneShare(pref, S[pref]);
    };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', end);
    bar.addEventListener('pointercancel', end);
  });
  return bar;
};
