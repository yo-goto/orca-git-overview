import { measure } from './anatomy-measure';
import { SCENARIOS, type Scenario } from './fixtures';
import { fakeOrca } from './host';
import { SHOT_SCENARIOS } from './shot-fixtures';
import { applyTheme } from './theme';

const params = new URLSearchParams(location.search);
const scenarios: Record<string, Scenario> = { ...SCENARIOS, ...SHOT_SCENARIOS };
const scenario: Scenario = scenarios[params.get('s') ?? 'changes'] ?? SCENARIOS.changes;
applyTheme(params.get('theme') !== 'light');

Object.assign(globalThis, { orca: fakeOrca(scenario).orca });

const query = scenario.search;
const typeQuery = (): void => {
  const box = document.querySelector<HTMLInputElement>('input.search');
  if (query === undefined) return;
  if (!box) {
    setTimeout(typeQuery, 50);
    return;
  }
  box.value = query;
  box.dispatchEvent(new Event('input', { bubbles: true }));
  // The panel draws the box again on input: press Enter in the new one.
  document.querySelector('input.search')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
};

const clicks = typeof scenario.click === 'string' ? [scenario.click] : (scenario.click ?? []);
let clickIndex = 0;
const target = clicks[clickIndex];
if (target !== undefined) {
  const press = (): void => {
    const selector = clicks[clickIndex];
    if (selector === undefined) {
      typeQuery();
      return;
    }
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) {
      setTimeout(press, 50);
      return;
    }
    el.click();
    clickIndex++;
    setTimeout(press, 0);
  };
  setTimeout(press, 0);
} else setTimeout(typeQuery, 0);

const draggedTab = scenario.dragPreview;
if (draggedTab !== undefined) {
  const preview = (): void => {
    const tab = document.querySelector<HTMLElement>(draggedTab);
    if (!tab) {
      setTimeout(preview, 50);
      return;
    }
    const transfer = new DataTransfer();
    transfer.setDragImage = (image) => {
      const copy = image.cloneNode(true);
      if (!(copy instanceof HTMLElement)) return;
      copy.style.left = '24px';
      copy.style.top = `${tab.getBoundingClientRect().bottom + 12}px`;
      document.body.append(copy);
    };
    tab.dispatchEvent(new DragEvent('dragstart', { dataTransfer: transfer, bubbles: true }));
    if (scenario.dropTarget !== undefined) {
      document
        .querySelector(scenario.dropTarget)
        ?.dispatchEvent(new DragEvent('dragover', { dataTransfer: transfer, bubbles: true, cancelable: true }));
    }
  };
  setTimeout(preview, 0);
}

const figure = params.get('anatomy');
if (figure !== null) measure(figure);
