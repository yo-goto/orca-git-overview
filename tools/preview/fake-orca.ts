import { SCENARIOS } from './fixtures';

const DARK: Record<string, string> = {
  background: '#1f1f1f',
  foreground: '#cccccc',
  card: '#181818',
  popover: '#202020',
  'popover-foreground': '#cccccc',
  primary: '#0078d4',
  'primary-foreground': '#ffffff',
  secondary: '#1f1f1f',
  'secondary-foreground': '#cccccc',
  muted: '#313131',
  'muted-foreground': '#9d9d9d',
  border: '#2b2b2b',
  input: '#3c3c3c',
  ring: '#0078d4',
};

const LIGHT: Record<string, string> = {
  background: '#ffffff',
  foreground: '#3b3b3b',
  card: '#f8f8f8',
  popover: '#f8f8f8',
  'popover-foreground': '#3b3b3b',
  primary: '#005fb8',
  'primary-foreground': '#ffffff',
  secondary: '#e5e5e5',
  'secondary-foreground': '#3b3b3b',
  muted: '#ffffff',
  'muted-foreground': '#3b3b3b',
  accent: '#f2f2f2',
  border: '#e5e5e5',
  input: '#cecece',
  ring: '#005fb8',
};

const params = new URLSearchParams(location.search);
const scenario = SCENARIOS[params.get('s') ?? 'changes'] ?? SCENARIOS.changes;
const dark = params.get('theme') !== 'light';

const root = document.documentElement;
root.classList.add(dark ? 'dark' : 'light');
for (const [k, v] of Object.entries(dark ? DARK : LIGHT)) root.style.setProperty(`--orca-${k}`, v);
root.style.setProperty('--orca-radius', '6px');
root.style.setProperty('--orca-font-sans', 'system-ui, sans-serif');
root.style.setProperty('--orca-font-mono', 'ui-monospace, Menlo, monospace');

const storage = new Map<string, unknown>(Object.entries(scenario.storage));
const settings: Record<string, unknown> = { language: 'en', refreshSeconds: 0, ...scenario.settings };
const handlers = scenario.handlers as Record<string, ((input: unknown) => unknown) | undefined>;

const fake = {
  plugin: {
    request: async (name: string, input?: unknown): Promise<unknown> => {
      const handler = handlers[name];
      if (!handler) throw new Error(`preview: no fixture for ${name}`);
      return structuredClone(handler(input));
    },
  },
  storage: {
    get: async (key: string): Promise<unknown> => structuredClone(storage.get(key) ?? null),
    set: async (key: string, value: unknown): Promise<void> => {
      storage.set(key, structuredClone(value));
    },
  },
  settings: { get: async (key: string): Promise<unknown> => settings[key] ?? null },
  on: () => ({ dispose: () => {} }),
};

Object.assign(globalThis, { orca: fake });
