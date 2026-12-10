import { SCENARIOS, type Scenario } from './fixtures';
import { fakeOrca } from './host';

const DARK: Record<string, string> = {
  background: '#1f1f1f',
  foreground: '#cccccc',
  card: '#181818',
  'card-foreground': '#cccccc',
  popover: '#202020',
  'popover-foreground': '#cccccc',
  primary: '#0078d4',
  'primary-foreground': '#ffffff',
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
  ring: '#0078d4',
};

const LIGHT: Record<string, string> = {
  background: '#ffffff',
  foreground: '#3b3b3b',
  card: '#f8f8f8',
  'card-foreground': '#3b3b3b',
  popover: '#f8f8f8',
  'popover-foreground': '#3b3b3b',
  primary: '#005fb8',
  'primary-foreground': '#ffffff',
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
  ring: '#005fb8',
};

const params = new URLSearchParams(location.search);
const scenario: Scenario = (SCENARIOS as Record<string, Scenario>)[params.get('s') ?? 'changes'] ?? SCENARIOS.changes;
const dark = params.get('theme') !== 'light';

const root = document.documentElement;
root.classList.add(dark ? 'dark' : 'light');
for (const [k, v] of Object.entries(dark ? DARK : LIGHT)) root.style.setProperty(`--orca-${k}`, v);
root.style.setProperty('--orca-radius', '6px');
root.style.setProperty('--orca-font-sans', 'system-ui, sans-serif');
root.style.setProperty('--orca-font-mono', 'ui-monospace, Menlo, monospace');

Object.assign(globalThis, { orca: fakeOrca(scenario).orca });

const target = scenario.click;
if (target) {
  const press = (): void => {
    const el = document.querySelector<HTMLElement>(target);
    if (el) el.click();
    else setTimeout(press, 50);
  };
  setTimeout(press, 0);
}
