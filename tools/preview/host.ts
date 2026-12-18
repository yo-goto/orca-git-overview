import type { Scenario } from './fixtures';

export type Call = {
  name: string;
  input: unknown;
};

export type FakeHost = {
  orca: unknown;
  calls: Call[];
  storage: Map<string, unknown>;
  settings: Record<string, unknown>;
  /** Fires an event the panel subscribed to with `orca.on`. */
  emit: (event: string, payload?: unknown) => void;
};

type Overrides = Record<string, (input: unknown) => unknown>;

export const fakeOrca = (
  scenario: Scenario,
  extra: Overrides = {},
  overrides: Record<string, unknown> = {},
): FakeHost => {
  const calls: Call[] = [];
  const storage = new Map<string, unknown>(Object.entries(structuredClone(scenario.storage)));
  const settings: Record<string, unknown> = { refreshSeconds: 0, ...scenario.settings, ...overrides };
  const listeners = new Map<string, (payload: unknown) => void>();
  const handlers = { ...scenario.handlers, ...extra } as Record<string, ((input: unknown) => unknown) | undefined>;
  const orca = {
    plugin: {
      on: () => ({ dispose: () => {} }),
      request: async (name: string, input?: unknown): Promise<unknown> => {
        calls.push({ name, input: structuredClone(input) });
        const handler = handlers[name];
        if (!handler) throw new Error(`preview: no fixture for ${name}`);
        return structuredClone(await handler(input));
      },
    },
    storage: {
      get: async (key: string): Promise<unknown> => structuredClone(storage.get(key)),
      set: async (key: string, value: unknown): Promise<void> => {
        storage.set(key, structuredClone(value));
      },
    },
    settings: { get: async (key: string): Promise<unknown> => settings[key] },
    shell: {
      openExternal: async (url: string): Promise<{ opened: boolean }> => {
        calls.push({ name: 'shell.openExternal', input: url });
        return { opened: true };
      },
    },
    on: (event: string, listener: (payload: unknown) => void) => {
      listeners.set(event, listener);
      return { dispose: () => {} };
    },
  };
  return { orca, calls, storage, settings, emit: (event, payload = {}) => listeners.get(event)?.(payload) };
};
