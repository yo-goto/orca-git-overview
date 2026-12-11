import type { Scenario } from './fixtures';

export interface Call {
  name: string;
  input: unknown;
}

export interface FakeHost {
  orca: unknown;
  calls: Call[];
  storage: Map<string, unknown>;
}

export function fakeOrca(scenario: Scenario, extra: Record<string, (input: unknown) => unknown> = {}): FakeHost {
  const calls: Call[] = [];
  const storage = new Map<string, unknown>(Object.entries(structuredClone(scenario.storage)));
  const settings: Record<string, unknown> = { language: 'en', refreshSeconds: 0, ...scenario.settings };
  const handlers = { ...scenario.handlers, ...extra } as Record<string, ((input: unknown) => unknown) | undefined>;
  const orca = {
    plugin: {
      request: async (name: string, input?: unknown): Promise<unknown> => {
        calls.push({ name, input: structuredClone(input) });
        const handler = handlers[name];
        if (!handler) throw new Error(`preview: no fixture for ${name}`);
        return structuredClone(await handler(input));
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
  return { orca, calls, storage };
}
