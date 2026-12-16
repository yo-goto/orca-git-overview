import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { SCENARIOS } from '../../tools/preview/fixtures';

import { mountPanel } from './panel-harness';

const scan = SCENARIOS.graph.handlers['repos.list']!();

test('panel: a new panel opens the state saved for the active workspace', async () => {
  // The last panel showed 'api' on the graph tab; this workspace was left on 'web' in the explorer
  const storage = {
    ...SCENARIOS.graph.storage,
    workspaces: [{ id: 'a', selected: '/Users/dev/work/web', tab: 'explorer', scroll: 0, reposScroll: 0, closed: [] }],
  };
  const scenario = SCENARIOS.graph as { storage: Record<string, unknown> };
  const original = scenario.storage;
  scenario.storage = storage;
  const panel = await mountPanel(Window, 'graph', { 'repos.list': () => ({ ...scan, workspaceId: 'a' }) });
  scenario.storage = original;
  assert.equal(panel.document.querySelector('.pane-repo .pane-path bdi')?.textContent, 'web');
  assert.equal(panel.document.querySelector('button.tab.on')?.getAttribute('aria-label'), 'Explorer');
  assert.deepEqual(panel.requests('repo.tree'), [{ path: '/Users/dev/work/web' }]);
  await panel.close();
});
