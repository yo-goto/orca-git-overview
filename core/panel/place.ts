import { PANE_MAX, PANE_MIN } from './prefs';

type Rect = { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number };
type Size = { readonly width: number; readonly height: number };
type Point = { readonly left: number; readonly top: number };
type Coords = { readonly x: number; readonly y: number };

const clamp = (n: number, min: number, max: number): number => Math.max(min, Math.min(n, max));

export const stepPane = (ratio: number, key: string): number | undefined => {
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return undefined;
  return clamp(ratio + (key === 'ArrowUp' ? -0.05 : 0.05), PANE_MIN, PANE_MAX);
};

type PaneDrag = { readonly start: number; readonly moved: number; readonly total: number; readonly minPx: number };

export const dragPane = ({ start, moved, total, minPx }: PaneDrag): number | undefined => {
  return total <= 2 * minPx ? undefined : clamp(start + moved, minPx, total - minPx) / total;
};

export const menuPosition = (anchor: Rect, menu: Size, view: Size): Point => {
  const above = anchor.bottom + menu.height + 4 > view.height;
  return {
    left: Math.max(4, Math.min(anchor.right - menu.width, view.width - menu.width - 4)),
    top: above ? Math.max(4, anchor.top - menu.height - 2) : anchor.bottom + 2,
  };
};

export const pointMenuPosition = (at: Coords, menu: Size, view: Size): Point => {
  const flip = (p: number, len: number, max: number): number => Math.max(4, p + len + 4 > max ? p - len : p);
  return { left: flip(at.x, menu.width, view.width), top: flip(at.y, menu.height, view.height) };
};

export const tipPosition = (anchor: Rect, tip: Size, view: Size): Point => {
  const above = anchor.bottom + 6 + tip.height > view.height;
  return {
    left: Math.max(4, Math.min(anchor.left, view.width - tip.width - 4)),
    top: above ? Math.max(4, anchor.top - 6 - tip.height) : anchor.bottom + 6,
  };
};

/** Orca marks the root of a panel with `light` or `dark`. */
export const themeOfClasses = (classes: readonly string[]): 'dark' | 'light' | undefined =>
  classes.includes('dark') ? 'dark' : classes.includes('light') ? 'light' : undefined;

export const themeOf = (background: string): 'dark' | 'light' | undefined => {
  const m = /rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(background);
  if (!m) return undefined;
  const luminance = (0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3])) / 255;
  return luminance < 0.5 ? 'dark' : 'light';
};
