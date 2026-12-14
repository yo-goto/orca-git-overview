import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

// happy-dom lays nothing out: every character is one unit wide, and every box has `width` of them.
let width = 40;
const observed = new Set<Element>();
let observerCallback: (entries: { target: Element }[]) => void = () => {};

class FakeResizeObserver {
  constructor(callback: (entries: { target: Element }[]) => void) {
    observerCallback = callback;
  }
  observe(target: Element): void {
    observed.add(target);
  }
  unobserve(target: Element): void {
    observed.delete(target);
  }
}

const resize = (to: number): void => {
  width = to;
  observerCallback([...observed].map((target) => ({ target })));
};

let panel: MountedPanel;
beforeAll(async () => {
  (globalThis as Record<string, unknown>).ResizeObserver = FakeResizeObserver;
  let proto = Object.getPrototypeOf(new Window().document.createElement('div')) as object;
  while (!Object.getOwnPropertyDescriptor(proto, 'clientWidth')) proto = Object.getPrototypeOf(proto) as object;
  Object.defineProperty(proto, 'clientWidth', { configurable: true, get: () => width });
  Object.defineProperty(proto, 'scrollWidth', {
    configurable: true,
    get(this: Element) {
      return this.textContent?.length ?? 0;
    },
  });
  panel = await mountPanel(Window, 'bookmark-paths');
});
afterAll(() => panel.close());

const elements = (selector: string): HTMLElement[] => [...panel.document.querySelectorAll<HTMLElement>(selector)];
const folders = (): HTMLElement[] => elements('.pane-repo details.dir > summary .stitle');
const texts = (list: HTMLElement[]): string[] => list.map((el) => el.textContent ?? '').sort();

test('a folder path that does not fit is shortened, and twins stay apart', () => {
  resize(40);
  assert.deepEqual(texts(folders()), [
    'docs/issues/explorer',
    '…/admin-console/…/invoice-table',
    '…/example/payment/adapter/persistence',
    '…/release-automation-workflow-for-marketplace-publishing',
    '…/web-dashboard/…/invoice-table',
  ]);
});

test('the folder under a file name and the path of a missing bookmark are shortened too', () => {
  resize(40);
  assert.deepEqual(texts(elements('.pane-repo .row:not(.repo) > .desc')), ['…/com/example/myapplication/ui/settings']);
  assert.deepEqual(texts(elements('.row.missing .fname')), ['…/resources/db/migration/removed.sql']);
});

const tooltips = (): (string | null)[] =>
  folders().map((el) => el.querySelector('[title]')?.getAttribute('title') ?? el.getAttribute('title'));

test('the tooltip of a shortened path has the whole of it, and a path shown whole has none', () => {
  resize(40);
  const whole = folders().find((el) => el.textContent === 'docs/issues/explorer')!;
  assert.equal(whole.getAttribute('title'), null);
  assert.ok(tooltips().includes('packages/web-dashboard/src/features/billing/components/invoice-table'));
});

test('widening the panel brings the whole paths back', () => {
  resize(40);
  resize(200);
  assert.ok(texts(folders()).includes('packages/web-dashboard/src/features/billing/components/invoice-table'));
  assert.deepEqual(
    tooltips().filter((t) => t !== null),
    [],
  );
});

test('the bookmarks of all repos shorten their paths the same way', async () => {
  await panel.click(panel.document.querySelector('.header button[aria-label="Bookmarks of all repos"]'));
  resize(40);
  const shown = texts(elements('.all-bookmarks-body details.dir details.dir > summary .stitle'));
  assert.ok(shown.includes('…/web-dashboard/…/invoice-table'), shown.join('\n'));
});
