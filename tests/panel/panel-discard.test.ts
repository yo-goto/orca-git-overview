import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';

import type { WriteOutcome } from '../../src/protocol/protocol';

import { SCENARIOS } from '../../tools/preview/fixtures';

import { mountPanel, type MountedPanel } from './panel-harness';

const API = '/Users/dev/work/api';
let result: WriteOutcome = { ok: true };

let panel: MountedPanel;
beforeAll(async () => {
  const files = SCENARIOS.changes.handlers['repo.files']!;
  panel = await mountPanel(Window, 'changes', {
    'file.discard': () => result,
    'repo.files': (input) => {
      const { path } = input as { path: string };
      const r = files({ path }) as { files: unknown[]; total: number };
      if (!path.endsWith('/api')) return r;
      return {
        files: [...r.files, { path: 'src/routes/new.ts', statusLetter: '?', changeGroup: 'untracked' }],
        total: r.total + 1,
      };
    },
  });
});
beforeEach(async () => {
  await panel.pick('api');
  panel.calls.length = 0;
  result = { ok: true };
});
afterAll(() => panel.close());

const $$ = (selector: string): HTMLElement[] => [...panel.document.querySelectorAll<HTMLElement>(selector)];
const rowNamed = (name: string): HTMLElement =>
  $$('.row').find((i) => i.querySelector('.fname')?.textContent === name)!;
const discardBtn = (name: string) => rowNamed(name).querySelector('button[aria-label="Discard changes"]');
const confirmRow = () => panel.document.querySelector('.confirm');
const prompt = () => confirmRow()?.querySelector('.confirm-text')?.textContent ?? null;
const confirmBtn = (label: string) =>
  [...(confirmRow()?.querySelectorAll('button') ?? [])].find((b) => b.textContent === label) ?? null;
const text = () => panel.document.querySelector('#app')!.textContent;
const folderDiscard = (section: string, name: string): Element | null => {
  const sec = $$('details:not(.dir)').find(
    (d) => d.querySelector(':scope > summary > .stitle')?.textContent === section,
  );
  const summary = [...(sec?.querySelectorAll('details.dir > summary') ?? [])].find(
    (s) => s.querySelector('.stitle')?.textContent === name,
  );
  if (!summary) throw new Error(`folder ${section}/${name} not found`);
  return summary.querySelector('button[aria-label="Discard folder changes"]');
};
const allDiscard = (section: string): Element | null => {
  const sec = $$('details:not(.dir)').find(
    (d) => d.querySelector(':scope > summary > .stitle')?.textContent === section,
  );
  if (!sec) throw new Error(`section ${section} not found`);
  return sec.querySelector(':scope > summary button[aria-label="Discard all changes"]');
};

test('panel: only unstaged and untracked rows offer to discard', async () => {
  await panel.pick('infra');
  assert.equal(discardBtn('main.tf'), null);
  assert.ok(discardBtn('README.md'));
  await panel.pick('api');
  assert.ok(discardBtn('session.ts'));
  assert.ok(discardBtn('auth.md'));
  assert.equal(discardBtn('refresh.ts'), null);
});

test('panel: discarding asks first, and cancel sends nothing', async () => {
  await panel.click(discardBtn('session.ts'));
  assert.equal(prompt(), 'Discard the changes to src/auth/session.ts?');
  assert.deepEqual(panel.requests('file.discard'), []);
  await panel.click(confirmBtn('Cancel'));
  assert.equal(confirmRow(), null);
  assert.deepEqual(panel.requests('file.discard'), []);
});

test('panel: confirming discards that file, then rereads only that repo', async () => {
  await panel.click(discardBtn('session.ts'));
  await panel.click(confirmBtn('Discard'));
  assert.deepEqual(panel.requests('file.discard'), [
    { path: API, files: ['src/auth/session.ts'], changeGroup: 'unstaged' },
  ]);
  assert.deepEqual(panel.requests('repo.status'), [{ path: API }]);
  assert.deepEqual(panel.requests('repo.files'), [{ path: API }]);
  assert.deepEqual(panel.requests('repos.list'), []);
  assert.equal(confirmRow(), null);
});

test('panel: an untracked file warns that it will be deleted', async () => {
  await panel.click(discardBtn('auth.md'));
  assert.equal(prompt(), 'Delete the untracked file docs/auth.md? This cannot be undone.');
  await panel.click(confirmBtn('Discard'));
  assert.deepEqual(panel.requests('file.discard'), [{ path: API, files: ['docs/auth.md'], changeGroup: 'untracked' }]);
});

test('panel: a failed discard says why', async () => {
  result = { ok: false, error: 'permission denied' };
  await panel.click(discardBtn('session.ts'));
  await panel.click(confirmBtn('Discard'));
  assert.match(text(), /Discard: permission denied/);
});

test('panel: folders of changes offer to discard, staged folders do not', () => {
  assert.ok(folderDiscard('Changes', 'src'));
  assert.ok(folderDiscard('Changes', 'docs'));
  assert.equal(folderDiscard('Staged', 'src/auth'), null);
});

test('panel: discarding a folder asks first with the counts, and cancel sends nothing', async () => {
  await panel.click(folderDiscard('Changes', 'src'));
  assert.equal(
    prompt(),
    'Discard the changes to 4 files in src/?' + '1 untracked file will be deleted. This cannot be undone.',
  );
  const row = confirmRow()!;
  assert.equal(row.closest('details.dir')?.querySelector(':scope > summary .stitle')?.textContent, 'src');
  assert.equal(row.previousElementSibling, null);
  await panel.click(confirmBtn('Cancel'));
  assert.equal(confirmRow(), null);
  assert.deepEqual(panel.requests('file.discard'), []);
});

test('panel: a folder with only changed files does not warn about deletion', async () => {
  await panel.click(folderDiscard('Changes', 'legacy'));
  assert.equal(prompt(), 'Discard the changes to 1 file in src/legacy/?');
  await panel.click(confirmBtn('Cancel'));
});

test('panel: confirming a folder restores its changed files, then removes its untracked ones', async () => {
  await panel.click(folderDiscard('Changes', 'src'));
  await panel.click(confirmBtn('Discard'));
  assert.deepEqual(panel.requests('file.discard'), [
    {
      path: API,
      files: ['src/auth/session.ts', 'src/legacy/cookie.ts', 'src/routes/login.ts'],
      changeGroup: 'unstaged',
    },
    { path: API, files: ['src/routes/new.ts'], changeGroup: 'untracked' },
  ]);
  assert.ok(panel.requests('repo.files').length > 0);
  assert.equal(confirmRow(), null);
});

test('panel: a failed folder discard stops before removing untracked files', async () => {
  result = { ok: false, error: 'permission denied' };
  await panel.click(folderDiscard('Changes', 'src'));
  await panel.click(confirmBtn('Discard'));
  assert.equal(panel.requests('file.discard').length, 1);
  assert.match(text(), /Discard: permission denied/);
});

test('panel: discarding a collapsed folder opens it to show the question', async () => {
  const details = folderDiscard('Changes', 'routes')!.closest('details')!;
  details.open = false;
  details.dispatchEvent(new panel.document.defaultView!.Event('toggle'));
  await panel.click(folderDiscard('Changes', 'routes'));
  const row = confirmRow()!;
  assert.equal(row.closest('details.dir')?.querySelector(':scope > summary .stitle')?.textContent, 'routes');
  assert.equal((row.closest('details.dir') as HTMLDetailsElement).open, true);
  await panel.click(confirmBtn('Cancel'));
});

test('panel: the Changes header offers to discard everything, the Staged header does not', () => {
  assert.ok(allDiscard('Changes'));
  assert.equal(allDiscard('Staged'), null);
});

test('panel: discarding everything asks at the top of the section, and cancel sends nothing', async () => {
  await panel.click(allDiscard('Changes'));
  assert.equal(
    prompt(),
    'Discard the changes to all 5 files?' + '2 untracked files will be deleted. This cannot be undone.',
  );
  assert.equal(confirmRow()!.previousElementSibling?.tagName, 'SUMMARY');
  await panel.click(confirmBtn('Cancel'));
  assert.equal(confirmRow(), null);
  assert.deepEqual(panel.requests('file.discard'), []);
});

test('panel: confirming discards every changed file, then removes every untracked one', async () => {
  await panel.click(allDiscard('Changes'));
  await panel.click(confirmBtn('Discard'));
  assert.deepEqual(panel.requests('file.discard'), [
    {
      path: API,
      files: ['src/auth/session.ts', 'src/legacy/cookie.ts', 'src/routes/login.ts'],
      changeGroup: 'unstaged',
    },
    { path: API, files: ['docs/auth.md', 'src/routes/new.ts'], changeGroup: 'untracked' },
  ]);
  assert.equal(confirmRow(), null);
});
