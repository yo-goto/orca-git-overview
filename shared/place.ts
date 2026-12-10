import { PANE_MAX, PANE_MIN } from './prefs';

type Rect = { left: number; right: number; top: number; bottom: number };
type Size = { width: number; height: number };

const clamp = (n: number, min: number, max: number): number => Math.max(min, Math.min(n, max));

export function stepPane(ratio: number, key: string): number | null {
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return null;
  return clamp(ratio + (key === 'ArrowUp' ? -0.05 : 0.05), PANE_MIN, PANE_MAX);
}

export function dragPane(start: number, moved: number, total: number, minPx: number): number | null {
  return total <= 2 * minPx ? null : clamp(start + moved, minPx, total - minPx) / total;
}

export function menuPosition(anchor: Rect, menu: Size, view: Size): { left: number; top: number } {
  const above = anchor.bottom + menu.height + 4 > view.height;
  return {
    left: Math.max(4, Math.min(anchor.right - menu.width, view.width - menu.width - 4)),
    top: above ? Math.max(4, anchor.top - menu.height - 2) : anchor.bottom + 2,
  };
}

export function pointMenuPosition(at: { x: number; y: number }, menu: Size, view: Size): { left: number; top: number } {
  const flip = (p: number, len: number, max: number): number => Math.max(4, p + len + 4 > max ? p - len : p);
  return { left: flip(at.x, menu.width, view.width), top: flip(at.y, menu.height, view.height) };
}

export function tipPosition(anchor: Rect, tip: Size, view: Size): { left: number; top: number } {
  const above = anchor.bottom + 6 + tip.height > view.height;
  return {
    left: Math.max(4, Math.min(anchor.left, view.width - tip.width - 4)),
    top: above ? Math.max(4, anchor.top - 6 - tip.height) : anchor.bottom + 6,
  };
}

export function themeOf(background: string): 'dark' | 'light' | null {
  const m = /rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(background);
  if (!m) return null;
  const luminance = (0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3])) / 255;
  return luminance < 0.5 ? 'dark' : 'light';
}
