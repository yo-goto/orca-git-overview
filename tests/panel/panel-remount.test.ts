// A second panel in one test file: the harness must give it a fresh module and its own window globals.
import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

const panels: MountedPanel[] = [];
afterAll(() => Promise.all(panels.map((p) => p.close())));

test('panel: mounting twice in one file gives each panel its own window', async () => {
  const first = await mountPanel(Window, 'changes');
  panels.push(first);
  const firstWindow = first.document.defaultView;
  const second = await mountPanel(Window, 'changes');
  panels.push(second);
  const secondWindow = second.document.defaultView;

  assert.ok(firstWindow !== secondWindow, 'the same window');
  assert.ok(globalThis.document === second.document, 'document is still the first window');
  assert.ok(second.document.querySelector('.row.repo') !== null, 'the second panel did not render');
  const globals = globalThis as Record<string, unknown>;
  const own = secondWindow as unknown as Record<string, unknown>;
  assert.ok(globals.HTMLElement === own.HTMLElement, 'global HTMLElement belongs to the first window');
  assert.ok(globals.getComputedStyle === own.getComputedStyle, 'global getComputedStyle belongs to the first window');
  assert.ok(first.document.querySelector('.row.repo') !== null, 'the first panel lost its content');
});
