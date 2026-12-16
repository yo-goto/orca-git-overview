import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'changes-bookmark-filter');
});
afterAll(() => panel.close());

test('changes: the bookmark filter is kept for the next time', () => {
  const toggle = panel.document.querySelector('button[aria-label="Only bookmarked"]');
  assert.equal(toggle?.getAttribute('aria-pressed'), 'true');
});
