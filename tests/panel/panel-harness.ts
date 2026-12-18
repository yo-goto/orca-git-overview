import type { Window } from 'happy-dom';
import { vi } from 'vitest';

import { SCENARIOS } from '../../tools/preview/fixtures';
import { fakeOrca, type FakeHost } from '../../tools/preview/host';

export type MountedPanel = FakeHost & {
  document: Document;
  requests: (name: string) => unknown[];
  click: (el: Element | null) => Promise<void>;
  /** Right-clicks `el` and presses the menu item labeled `label`. */
  fromMenu: (el: Element | null, label: string) => Promise<void>;
  type: (el: Element | null, text: string) => Promise<void>;
  choose: (el: Element | null, value: string) => Promise<void>;
  pick: (repo: string) => Promise<void>;
  /** Reports the panel as hidden or shown, as an IntersectionObserver does in Orca. */
  setShown: (shown: boolean) => Promise<void>;
  close: () => Promise<void>;
};

let mounted = false;
// Globals that an earlier window put there: replaced by the next window. Others (Node's own) are kept.
const installed = new Set<string>();

const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};

const install = (win: Window): void => {
  const g = globalThis as Record<string, unknown>;
  for (const k of Object.getOwnPropertyNames(win)) {
    if (k in g && !installed.has(k)) continue;
    try {
      g[k] = (win as unknown as Record<string, unknown>)[k];
      installed.add(k);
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
  // The panel module starts on import, so a second panel in the same file needs a fresh module.
  if (mounted) vi.resetModules();
  mounted = true;
  const host = fakeOrca(SCENARIOS[name], extra, settings);
  const win = new Win({ url: 'https://panel.test/' });
  install(win);
  (globalThis as Record<string, unknown>).orca = host.orca;
  // happy-dom lays nothing out, so its observer never reports.
  const observers: ((entries: { isIntersecting: boolean }[]) => void)[] = [];
  (globalThis as Record<string, unknown>).IntersectionObserver = class {
    constructor(report: (entries: { isIntersecting: boolean }[]) => void) {
      observers.push(report);
    }
    observe(): void {}
  };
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
    fromMenu: async (el, label) => {
      if (!el) throw new Error('fromMenu: element not found');
      el.dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true }) as unknown as Event);
      await click([...document.querySelectorAll('.menu-item')].find((b) => b.textContent === label) ?? null);
    },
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
    setShown: async (shown) => {
      for (const report of observers) report([{ isIntersecting: shown }]);
      await settle();
    },
    close: async () => {
      await win.happyDOM.close();
    },
  };
};
