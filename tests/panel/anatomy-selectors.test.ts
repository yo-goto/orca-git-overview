import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { FIGURES } from '../../tools/preview/anatomy-parts';
import { SCENARIOS, type Scenario } from '../../tools/preview/fixtures';

import { mountPanel, type MountedPanel } from './panel-harness';

// The preview does these steps of a scenario itself; mountPanel does not.
const play = async (panel: MountedPanel, scenario: Scenario): Promise<void> => {
  for (const selector of [scenario.click ?? []].flat()) await panel.click(panel.document.querySelector(selector));
  const { dragPreview, dropTarget } = scenario;
  if (dragPreview === undefined || dropTarget === undefined) return;
  const win = panel.document.defaultView as unknown as Window;
  const dataTransfer = new win.DataTransfer();
  for (const [selector, type] of [
    [dragPreview, 'dragstart'],
    [dropTarget, 'dragover'],
  ] as const) {
    const event = Object.assign(new win.Event(type, { bubbles: true, cancelable: true }), { dataTransfer });
    panel.document.querySelector(selector)?.dispatchEvent(event as unknown as Event);
  }
};

test('anatomy: every selector matches an element', async () => {
  const missing: string[] = [];
  for (const figure of FIGURES) {
    const panel = await mountPanel(Window, figure.scenario);
    await play(panel, SCENARIOS[figure.scenario]);
    for (const selector of figure.click ?? []) await panel.click(panel.document.querySelector(selector));
    for (const { term, selector } of figure.parts)
      if (panel.document.querySelector(selector) === null) missing.push(`${figure.name}: ${term} (${selector})`);
    await panel.close();
  }
  assert.deepEqual(missing, []);
});
