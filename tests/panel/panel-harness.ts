import type { Window } from 'happy-dom';

import { SCENARIOS } from '../../tools/preview/fixtures';
import { fakeOrca, type FakeHost } from '../../tools/preview/host';

export type MountedPanel = FakeHost & {
  document: Document;
  requests: (name: string) => unknown[];
  click: (el: Element | null) => Promise<void>;
  type: (el: Element | null, text: string) => Promise<void>;
  choose: (el: Element | null, value: string) => Promise<void>;
  pick: (repo: string) => Promise<void>;
  close: () => Promise<void>;
};

let mounted = false;

const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};

const install = (win: Window): void => {
  const g = globalThis as Record<string, unknown>;
  for (const k of Object.getOwnPropertyNames(win)) {
    if (k in g) continue;
    try {
      g[k] = (win as unknown as Record<string, unknown>)[k];
    } catch {
      continue;
    }
  }
  g.window = win;
  g.document = win.document;
};

export const mountPanel = async (
  Win: typeof Window,
  name: keyof typeof SCENARIOS,
  extra: Record<string, (input: unknown) => unknown> = {},
  settings: Record<string, unknown> = {},
): Promise<MountedPanel> => {
  if (mounted) throw new Error('mountPanel: the panel module loads once per test file');
  mounted = true;
  const host = fakeOrca(SCENARIOS[name], extra, settings);
  const win = new Win({ url: 'https://panel.test/' });
  install(win);
  (globalThis as Record<string, unknown>).orca = host.orca;
  await import('../../src/panel/main');
  await settle();
  const document = win.document as unknown as Document;
  const click = async (el: Element | null): Promise<void> => {
    if (!el) throw new Error('click: element not found');
    (el as HTMLElement).click();
    await settle();
  };
  return {
    ...host,
    document,
    requests: (n) => host.calls.filter((c) => c.name === n).map((c) => c.input),
    click,
    type: async (el, text) => {
      if (!el) throw new Error('type: element not found');
      const input = el as HTMLTextAreaElement;
      input.value = text;
      input.dispatchEvent(new win.Event('input', { bubbles: true }) as unknown as Event);
      await settle();
    },
    choose: async (el, value) => {
      if (!el) throw new Error('choose: element not found');
      const select = el as HTMLSelectElement;
      select.value = value;
      select.dispatchEvent(new win.Event('change', { bubbles: true }) as unknown as Event);
      await settle();
    },
    pick: (repo) =>
      click(
        [...document.querySelectorAll('.row.repo')].find((r) => r.querySelector('.fname')?.textContent === repo) ??
          null,
      ),
    close: async () => {
      await win.happyDOM.close();
    },
  };
};
