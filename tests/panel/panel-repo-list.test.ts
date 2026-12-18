import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';

import type { RepoStatus } from '../../src/protocol/protocol';

import { SCENARIOS } from '../../tools/preview/fixtures';

import { mountPanel, type MountedPanel } from './panel-harness';

const ROOT = '/Users/dev/work';
const base = SCENARIOS.changes.handlers['repos.list']!();
const repos: RepoStatus[] = [
  ...base.repos.map((r) => (r.name === 'packages/ui' && r.error === undefined ? { ...r, unstaged: 1 } : r)),
  { name: 'api/lib', path: `${ROOT}/api/lib`, error: 'e' },
];

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'changes', {
    'repos.list': () => ({ ...base, repos }),
    'repo.fetch': () => ({ ok: true }),
  });
});
beforeEach(() => {
  panel.calls.length = 0;
});
afterAll(() => panel.close());

const all = (selector: string, root: ParentNode = panel.document): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>(selector),
];
const row = (name: string): HTMLElement | undefined =>
  all('.row.repo').find((r) => r.querySelector('.fname')?.textContent === name);
const desc = (name: string): string[] =>
  [...(row(name)?.querySelector('.desc')?.children ?? [])].map((e) => e.textContent);
const folderGroup = (name: string): HTMLDetailsElement =>
  all('.pane-repos details.dir').find(
    (d) => d.querySelector(':scope > summary .stitle')?.textContent === name,
  ) as HTMLDetailsElement;

test('panel: a repo row shows its branch, change counts, upstream state and stash', () => {
  assert.deepEqual(desc('api'), ['feat/auth-refresh', '2 S', '3 M', '1 ?', 'stash 1']);
  assert.equal(row('api')?.querySelector('.arrows')?.textContent, '↑2 ↓0');
  assert.equal(row('web')?.querySelector('.arrows')?.textContent, '↑0 ↓4');
  assert.deepEqual(desc('docs'), ['main']);
  assert.equal(row('docs')?.querySelector('.arrows'), null);
  assert.deepEqual(desc('infra'), ['release/2026-12', '2 !', '1 M']);
  assert.deepEqual(desc('cli'), ['main', 'no upstream']);
  assert.deepEqual(desc('ui'), ['detached HEAD', '1 M']);
  assert.match(row('legacy')?.textContent ?? '', /bad object HEAD/);
});

test('panel: a folder group shows how many of its repos have changes, and collapses', async () => {
  const group = folderGroup('packages');
  assert.equal(group.querySelector(':scope > summary .pill')?.textContent, '1');
  assert.equal(group.open, true);
  group.open = false;
  group.dispatchEvent(new panel.document.defaultView!.Event('toggle'));
  await panel.click(panel.document.querySelector('button[aria-label="Flat list of repos"]'));
  await panel.click(panel.document.querySelector('button[aria-label="Repos grouped by folder (collapsible)"]'));
  assert.equal(folderGroup('packages').open, false);
});

test('panel: hiding a folder hides its repos, and Fetch leaves hidden repos out', async () => {
  const hideTitle = () => folderGroup('packages').querySelector(':scope > summary .hide-btn')?.getAttribute('title');
  assert.match(hideTitle() ?? '', /^Hide the 2 repos in /);
  await panel.click(folderGroup('packages').querySelector(':scope > summary .hide-btn'));
  assert.deepEqual((panel.storage.get('hidden') as string[]).sort(), [`${ROOT}/packages/cli`, `${ROOT}/packages/ui`]);
  assert.equal(row('ui'), undefined);
  await panel.click(panel.document.querySelector('button[aria-label^="2 hidden"]'));
  assert.match(hideTitle() ?? '', /^Show the 2 repos in .* again$/);
  await panel.click(panel.document.querySelector('button[aria-label^="2 hidden"]'));
  assert.equal(row('ui'), undefined);
  await panel.click(panel.document.querySelector('.ico-btn[aria-label^="Fetch"]'));
  const fetched = (panel.requests('repo.fetch') as { path: string }[]).map((i) => i.path).sort();
  assert.deepEqual(
    fetched,
    repos
      .filter((r) => !r.name.startsWith('packages/'))
      .map((r) => r.path)
      .sort(),
  );
});

test('panel: nested repo rows are drawn under the parent row and hiding the parent hides only it', async () => {
  const nestedRows = () => row('api')?.nextElementSibling;
  assert.equal(nestedRows()?.classList.contains('tree'), true);
  assert.deepEqual(
    all('.row.repo .fname', nestedRows() as ParentNode).map((e) => e.textContent),
    ['lib'],
  );
  await panel.click(row('api')?.querySelector('.hide-btn') ?? null);
  assert.equal(row('api') === undefined, true);
  assert.equal((panel.storage.get('hidden') as string[]).includes(`${ROOT}/api/lib`), false);
  assert.equal(folderGroup('api').querySelector('.row.repo .fname')?.textContent, 'lib');
});
