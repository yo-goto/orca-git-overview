import type { Scenario } from './fixtures';

export type Call = {
  name: string;
  input: unknown;
};

export type FakeHost = {
  orca: unknown;
  calls: Call[];
  storage: Map<string, unknown>;
};

export const fakeOrca = (scenario: Scenario, extra: Record<string, (input: unknown) => unknown> = {}): FakeHost => {
  const calls: Call[] = [];
  const storage = new Map<string, unknown>(Object.entries(structuredClone(scenario.storage)));
  const settings: Record<string, unknown> = { refreshSeconds: 0, ...scenario.settings };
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
    on: () => ({ dispose: () => {} }),
  };
  return { orca, calls, storage };
};
