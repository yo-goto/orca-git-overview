import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { mountPanel } from './panel-harness';

test('pr: a disabled PR tab makes no GitHub requests even when refreshed', async () => {
  const panel = await mountPanel(Window, 'prDisabled');
  try {
    assert.match(panel.document.querySelector('.pane-repo > .pane-body')?.textContent ?? '', /disabled/);
    await panel.pick('web');
    await panel.pick('api');
    await panel.click(panel.document.querySelector('.pane-repo button[aria-label="Refresh this repo"]'));
    assert.deepEqual(panel.requests('repo.pr'), []);
  } finally {
    await panel.close();
  }
});
