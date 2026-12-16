// Runs inside the previewed panel: presses what the figure asks for, then reports where its parts are.
import { FIGURES, type Figure } from './anatomy-parts';

const SETTLE_MS = 1500;
const STEP_MS = 300;

const visibleRect = (selector: string) => {
  const el = document.querySelector(selector);
  if (!el) return false;
  const { x, y, width, height } = el.getBoundingClientRect();
  const hit = document.elementFromPoint(x + width / 2, y + Math.min(height / 2, 10));
  const shown = width > 0 && height > 0 && x >= 0 && y >= 0 && y < innerHeight && hit !== null;
  return shown && (el.contains(hit) || hit.contains(el)) ? { x, y, width, height } : false;
};

const report = ({ parts }: Figure): void =>
  parent.postMessage(JSON.stringify(parts.map((p) => visibleRect(p.selector))), '*');

export const measure = (name: string): void => {
  const figure = FIGURES.find((f) => f.name === name);
  if (!figure) return;
  const steps = figure.click ?? [];
  const press = (i: number): void => {
    const selector = steps[i];
    if (selector === undefined) {
      setTimeout(() => report(figure), STEP_MS);
      return;
    }
    document.querySelector<HTMLElement>(selector)?.click();
    setTimeout(() => press(i + 1), STEP_MS);
  };
  setTimeout(() => press(0), SETTLE_MS);
};
