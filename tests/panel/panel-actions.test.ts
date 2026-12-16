import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';

import { SCENARIOS } from '../../tools/preview/fixtures';

import { mountPanel, type MountedPanel } from './panel-harness';

const ROOT = '/Users/dev/work';
const API = `${ROOT}/api`;
const scan = SCENARIOS.changes.handlers['repos.list']!();
let agents: { terminalId: string; title: string; agent: string }[] = [];
let fetchFailsFor: string | undefined;

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'changes', {
    'repos.list': () => scan,
    'agents.targets': () => ({ agents, chats: 0 }),
    'file.open': () => ({ opened: true }),
    'file.reveal': () => ({ opened: true }),
    'file.sendToAgent': () => ({ accepted: true }),
    'file.diff.open': () => ({ opened: true }),
    'file.stage': () => ({ ok: true }),
    'repo.open': () => ({ opened: true }),
    'repo.fetch': (input) =>
      fetchFailsFor !== undefined && (input as { path: string }).path.endsWith(fetchFailsFor)
        ? { ok: false, error: 'no remote' }
        : { ok: true },
    'trust.add': () => ({ ok: true }),
  });
});
beforeEach(() => {
  panel.calls.length = 0;
});
afterAll(() => panel.close());

const $ = (selector: string, root: ParentNode = panel.document): HTMLElement | null => root.querySelector(selector);
const $$ = (selector: string): HTMLElement[] => [...panel.document.querySelectorAll<HTMLElement>(selector)];
const button = (label: string, root?: ParentNode) => $(`button[aria-label="${label}"]`, root);
const tab = (label: string) => panel.click($(`button.tab[aria-label="${label}"]`));
const rowNamed = (name: string): HTMLElement =>
  $$('.row').find((i) => (i.querySelector('.fname') ?? i.querySelector('.title'))?.textContent === name)!;
const folder = (name: string): HTMLElement =>
  $$('details.dir > summary').find((s) => s.querySelector('.stitle')?.textContent === name)!;
const text = () => $('#app')!.textContent;
const fire = async (el: Element, type: string, props: Record<string, unknown> = {}): Promise<void> => {
  const event = new panel.document.defaultView!.Event(type);
  Object.assign(event, props);
  el.dispatchEvent(event);
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};
const choose = async (value: string): Promise<void> => {
  const select = $('select') as HTMLSelectElement;
  select.value = value;
  await fire(select, 'change');
};

test('panel: a changed file row stages, opens and shows the native diff', async () => {
  await panel.click(button('Stage (git add)', rowNamed('session.ts')));
  assert.deepEqual(panel.requests('file.stage'), [{ path: API, op: 'stage', files: ['src/auth/session.ts'] }]);
  await panel.click(button('Open file', rowNamed('session.ts')));
  assert.deepEqual(panel.requests('file.open'), [{ repoPath: API, file: 'src/auth/session.ts' }]);
  await panel.click(button("Native diff: Orca's diff view in a tab", rowNamed('session.ts')));
  assert.deepEqual(panel.requests('file.diff.open'), [
    { path: API, file: 'src/auth/session.ts', changeGroup: 'unstaged', engine: 'native' },
  ]);
});

test('panel: the open button asks for the repo workspace', async () => {
  await panel.click(button('Open the repo workspace'));
  assert.deepEqual(panel.requests('repo.open'), [{ path: API }]);
});

test('panel: the list and tree buttons are remembered for files and repos', async () => {
  await panel.click(button('Flat list'));
  assert.equal(panel.storage.get('fileView'), 'flat');
  assert.equal(rowNamed('session.ts').querySelector('.desc')?.textContent, 'src/auth');
  await panel.click(button('Tree by folder'));
  assert.equal(panel.storage.get('fileView'), 'tree');
  await panel.click(button('Flat list of repos'));
  assert.equal(panel.storage.get('repoView'), 'flat');
  await panel.click(button('Repos grouped by folder (collapsible)'));
  assert.equal(panel.storage.get('repoView'), 'tree');
});

test('panel: an explorer file can be opened, revealed and dragged', async () => {
  await tab('Explorer');
  await panel.click(rowNamed('README.md'));
  await panel.click(button("Reveal in Orca's Explorer (also opens the file)", rowNamed('README.md')));
  assert.deepEqual(panel.requests('file.open'), [{ repoPath: API, file: 'README.md' }]);
  assert.deepEqual(panel.requests('file.reveal'), [{ repoPath: API, file: 'README.md' }]);
  const data: Record<string, string> = {};
  await fire(rowNamed('README.md'), 'dragstart', {
    dataTransfer: { setData: (k: string, v: string) => (data[k] = v) },
  });
  assert.deepEqual(data, { 'text/plain': '@api/README.md' });
});

test('panel: sending a file goes to the only agent, or asks which one', async () => {
  const send = () => panel.click(rowNamed('README.md').querySelector('button'));
  await send();
  assert.match(text(), /agent/i);
  assert.deepEqual(panel.requests('file.sendToAgent'), []);
  agents = [{ terminalId: 't1', title: 'one', agent: 'claude' }];
  await send();
  agents = [...agents, { terminalId: 't2', title: 'two', agent: 'codex' }];
  await send();
  await panel.click($$('.menu-item')[1]!);
  assert.equal($('.menu'), null);
  assert.deepEqual(panel.requests('file.sendToAgent'), [
    { repoPath: API, file: 'README.md', terminalId: 't1' },
    { repoPath: API, file: 'README.md', terminalId: 't2' },
  ]);
});

test('panel: bookmarks can be added, listed, filtered and removed', async () => {
  await panel.click(button('Bookmark: show it in the Bookmarks tab', rowNamed('README.md')));
  await panel.click(button('Bookmark: show it in the Bookmarks tab', folder('src')));
  assert.deepEqual(panel.storage.get('bookmarks'), { [API]: ['README.md', 'src/'] });
  await tab('Bookmarks');
  assert.notEqual(folder('src'), undefined);
  assert.notEqual(rowNamed('README.md'), undefined);
  await panel.click(button('Only with changes', $('.pane-repo')!));
  assert.equal(panel.storage.get('bookmarksChanged'), true);
  assert.equal(rowNamed('README.md'), undefined);
  await panel.click(button('Only with changes', $('.pane-repo')!));
  await panel.click(button('Remove the bookmark', rowNamed('README.md')));
  await panel.click(button('Remove the bookmark', folder('src')));
  assert.deepEqual(panel.storage.get('bookmarks'), {});
  assert.match(text(), /No bookmarks\./);
});

test('panel: a graph file opens its diff at that commit', async () => {
  await tab('Graph');
  await panel.click($$('.grow').find((r) => r.textContent.includes('describe the session lifetime'))!);
  await panel.click(rowNamed('refresh.ts'));
  assert.deepEqual(panel.requests('file.diff.open'), [
    { path: API, engine: 'plugin', file: 'src/auth/refresh.ts', changeGroup: 'unstaged', hash: 'c6' },
  ]);
});

test('panel: the splitter keys resize the commit list and are remembered', async () => {
  await fire($('.pane-repo + .vsplit')!, 'keydown', { key: 'ArrowDown' });
  const share = panel.storage.get('paneR') as number;
  assert.ok(share > 0.55);
  assert.equal(parseFloat($('.pane-repo')!.style.flex), Number(share.toFixed(2)));
});

test('panel: the branch filter and the remotes box reload the graph', async () => {
  await choose('main');
  await panel.click($('.stack.gfill input[type="checkbox"]'));
  assert.equal(panel.storage.get('graphRemotes'), false);
  assert.deepEqual(panel.requests('repo.graph'), [
    { path: API, limit: 300, remotes: true, branch: 'main' },
    { path: API, limit: 300, remotes: false, branch: 'main' },
  ]);
});

test('panel: the uncommitted row goes to the changes tab', async () => {
  await choose('');
  await panel.click($('.grow.unc'));
  assert.equal(panel.storage.get('tab'), 'changes');
  assert.ok($('#commit-msg'));
});

test('panel: hiding a repo is remembered and can be shown again', async () => {
  await panel.click(rowNamed('docs').querySelector('.hide-btn'));
  assert.deepEqual(panel.storage.get('hidden'), [`${ROOT}/docs`]);
  assert.equal(rowNamed('docs'), undefined);
  const counter = () => $('.pane-repos > .pane-head button[aria-label^="1 hidden"]');
  assert.equal(counter()!.textContent, '1');
  assert.equal(counter()!.getAttribute('aria-pressed'), 'false');
  await panel.click(counter());
  assert.equal(counter()!.getAttribute('aria-pressed'), 'true');
  assert.ok(rowNamed('docs').classList.contains('hidden'));
  await panel.click(rowNamed('docs').querySelector('.hide-btn'));
  assert.deepEqual(panel.storage.get('hidden'), []);
});

test('panel: "only with changes" in the Repositories header hides clean repos', async () => {
  const filter = () => button('Only with changes', $('.pane-repos .pane-head')!);
  assert.equal(filter()!.getAttribute('aria-pressed'), 'false');
  await panel.click(filter());
  assert.equal(filter()!.getAttribute('aria-pressed'), 'true');
  assert.equal(panel.storage.get('onlyDirty'), true);
  assert.equal(rowNamed('docs'), undefined);
  await panel.click(filter());
  assert.equal(filter()!.getAttribute('aria-pressed'), 'false');
  assert.notEqual(rowNamed('docs'), undefined);
});

test('panel: only toggle buttons have a pressed state, and disclosure buttons an expanded one', async () => {
  assert.equal(button('Refresh all repos')!.hasAttribute('aria-pressed'), false);
  const history = () =>
    button('File history: commits that touched this file (follows renames)', rowNamed('session.ts'))!;
  assert.equal(history().getAttribute('aria-expanded'), 'false');
  assert.equal(history().hasAttribute('aria-pressed'), false);
  await panel.click(history());
  assert.equal(history().getAttribute('aria-expanded'), 'true');
  await panel.click(history());
  assert.equal(history().getAttribute('aria-expanded'), 'false');
});

test('panel: trusting a skipped folder adds it and rescans', async () => {
  await panel.click($$('.trust-btn').at(-1)!);
  assert.deepEqual(panel.requests('trust.add'), [{ path: '/Users/dev/vendor-sdk' }]);
  assert.equal(panel.requests('repos.list').length, 1);
});

test('panel: fetch all fetches each visible repo once, then rescans', async () => {
  await panel.click($('.ico-btn[aria-label^="Fetch"]'));
  const paths = (panel.requests('repo.fetch') as { path: string }[]).map((i) => i.path);
  assert.deepEqual(paths.sort(), scan.repos.map((r) => r.path).sort());
  assert.equal(panel.requests('repos.list').length, 1);
});

const NOTE_EXPIRY_MS = 8_000;

const fetchAllCountingNoteTimers = async (): Promise<number> => {
  const real = globalThis.setTimeout;
  let scheduled = 0;
  globalThis.setTimeout = ((fn: () => void, ms?: number, ...args: unknown[]) => {
    if (ms !== NOTE_EXPIRY_MS) return real(fn, ms, ...args);
    scheduled++;
    return real(() => undefined, 0);
  }) as typeof setTimeout;
  try {
    await panel.click($('.ico-btn[aria-label^="Fetch"]'));
  } finally {
    globalThis.setTimeout = real;
  }
  return scheduled;
};

test('panel: the fetch notice goes away by itself only when every repo succeeded', async () => {
  assert.equal(await fetchAllCountingNoteTimers(), 1);

  fetchFailsFor = '/api';
  try {
    assert.equal(await fetchAllCountingNoteTimers(), 0);
    assert.match(text(), /Fetch failed on 1 of/);
    assert.match(text(), /api: no remote/);
  } finally {
    fetchFailsFor = undefined;
  }
});
