import { SCENARIOS, type Scenario } from './fixtures';
import { fakeOrca } from './host';

const DARK: Record<string, string> = {
  background: '#181818',
  foreground: '#f0f0f0',
  card: '#181818',
  'card-foreground': '#cccccc',
  popover: '#171717',
  'popover-foreground': '#f0f0f0',
  primary: '#e5e5e5',
  'primary-foreground': '#171717',
  secondary: '#1f1f1f',
  'secondary-foreground': '#cccccc',
  muted: '#313131',
  'muted-foreground': '#9d9d9d',
  accent: '#2a2d2e',
  'accent-foreground': '#cccccc',
  destructive: '#f85149',
  'destructive-foreground': '#ffffff',
  border: '#2b2b2b',
  input: '#3c3c3c',
  ring: '#737373',
};

const LIGHT: Record<string, string> = {
  background: '#f0f0f0',
  foreground: '#0a0a0a',
  card: '#f8f8f8',
  'card-foreground': '#3b3b3b',
  popover: '#ffffff',
  'popover-foreground': '#0a0a0a',
  primary: '#171717',
  'primary-foreground': '#fafafa',
  secondary: '#e5e5e5',
  'secondary-foreground': '#3b3b3b',
  muted: '#ffffff',
  'muted-foreground': '#3b3b3b',
  accent: '#f2f2f2',
  'accent-foreground': '#3b3b3b',
  destructive: '#cf222e',
  'destructive-foreground': '#ffffff',
  border: '#e5e5e5',
  input: '#cecece',
  ring: '#a1a1a1',
};

const params = new URLSearchParams(location.search);
const scenario: Scenario = (SCENARIOS as Record<string, Scenario>)[params.get('s') ?? 'changes'] ?? SCENARIOS.changes;
const dark = params.get('theme') !== 'light';

const root = document.documentElement;
root.classList.add(dark ? 'dark' : 'light');
for (const [k, v] of Object.entries(dark ? DARK : LIGHT)) root.style.setProperty(`--orca-${k}`, v);
root.style.setProperty('--orca-radius', '0.625rem');
root.style.setProperty('--orca-font-sans', 'system-ui, sans-serif');
root.style.setProperty('--orca-font-mono', 'ui-monospace, Menlo, monospace');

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
