import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

const API = '/Users/dev/work/api';
const PATH = 'src/core/panel/model.ts';
const LEVELS = ['src', 'core', 'panel'];

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'bookmarks', {
    'repo.files': () => ({ files: [{ path: PATH, statusLetter: 'M', changeGroup: 'unstaged' }], total: 1 }),
    'repo.tree': () => ({ paths: [PATH], dirs: [], total: 1 }),
  });
});
beforeEach(async () => {
  await panel.pick('api');
});
afterAll(() => panel.close());

const body = (): Element => panel.document.querySelector('.pane-repo > .pane-body')!;
const tab = (label: string) => panel.click(panel.document.querySelector(`button.tab[aria-label="${label}"]`));
const title = (folder: Element): string => folder.querySelector(':scope > summary .stitle')?.textContent ?? '';
// A closed folder has no content yet, so it is opened before looking inside.
const open = (folder: Element): void => {
  (folder as HTMLDetailsElement).open = true;
  folder.dispatchEvent(new panel.document.defaultView!.Event('toggle'));
};
/** The folder lines from the outermost one down to the folder of the file. */
const chain = (): string[] => {
  const out: string[] = [];
  let folder = [...body().querySelectorAll('details.dir')].find((d) => title(d) === 'src');
  while (folder !== undefined) {
    open(folder);
    out.push(title(folder));
    folder = folder.querySelector(':scope > .tree > details.dir') ?? undefined;
  }
  return out;
};

const star = (name: string): Element | null => {
  const folder = [...body().querySelectorAll('details.dir')].find((d) => title(d) === name);
  return folder?.querySelector(':scope > summary button[aria-label^="Bookmark:"]') ?? null;
};

test('panel: every folder of a file tree has its own line', async () => {
  await tab('Changes');
  assert.deepEqual(chain(), LEVELS);
  await tab('Explorer');
  assert.deepEqual(chain(), LEVELS);
  await panel.click(star('src'));
  await tab('Bookmarks');
  assert.deepEqual(chain(), LEVELS);
});

test('explorer: a folder in the middle of a chain can be bookmarked', async () => {
  await tab('Explorer');
  const src = [...body().querySelectorAll('details.dir')].find((d) => title(d) === 'src');
  assert.ok(src !== undefined);
  open(src);
  await panel.click(star('core'));
  const stored = panel.storage.get('bookmarks') as Record<string, string[]>;
  assert.equal(stored[API]?.includes('src/core/'), true);
});
