import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'changes');
});
afterAll(() => panel.close());

const all = (selector: string): HTMLElement[] => [...panel.document.querySelectorAll<HTMLElement>(selector)];
const row = (name: string): HTMLElement | undefined =>
  all('.row.repo').find((r) => r.querySelector('.fname')?.textContent === name);
const folderGroup = (name: string): HTMLDetailsElement =>
  all('.pane-repos details.dir').find(
    (d) => d.querySelector(':scope > summary .stitle')?.textContent === name,
  ) as HTMLDetailsElement;
const searchButton = (): HTMLElement => all('.pane-repos button[aria-label="Search repos"]')[0]!;
const searchBox = (): HTMLInputElement | null => panel.document.querySelector<HTMLInputElement>('#q-repos');
const listed = (): string[] => all('.row.repo .fname').map((e) => e.textContent);
const type = async (value: string): Promise<void> => {
  const box = searchBox()!;
  box.value = value;
  box.dispatchEvent(new panel.document.defaultView!.Event('input', { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 0));
};
const escape = async (): Promise<void> => {
  const view = panel.document.defaultView!;
  searchBox()!.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 0));
};

test('panel: the header button opens and closes the repo search', async () => {
  const before = listed();
  assert.equal(searchBox() === null, true);
  await panel.click(searchButton());
  assert.equal(panel.document.activeElement?.id, 'q-repos');
  assert.equal(searchButton().getAttribute('aria-expanded'), 'true');
  await type('infra');
  assert.deepEqual(listed(), ['infra']);
  await panel.click(searchButton());
  assert.equal(searchBox() === null, true);
  assert.deepEqual(listed(), before);
});

test('panel: Escape clears the repo search, then closes it', async () => {
  await panel.click(searchButton());
  await type('infra');
  await escape();
  assert.equal(searchBox()?.value, '');
  await escape();
  assert.equal(searchBox() === null, true);
});

test('panel: the search opens closed folders in the repo tree', async () => {
  await panel.click(panel.document.querySelector('button[aria-label="Repos grouped by folder (collapsible)"]'));
  const group = folderGroup('packages');
  group.open = false;
  group.dispatchEvent(new panel.document.defaultView!.Event('toggle'));
  await panel.click(searchButton());
  await type('cli');
  assert.equal(folderGroup('packages').open, true);
  assert.equal(row('cli') !== undefined, true);
  await panel.click(searchButton());
  assert.equal(folderGroup('packages').open, false);
});

test('panel: hiding a folder during a search hides only the matches', async () => {
  await panel.click(searchButton());
  await type('packages ui');
  await panel.click(folderGroup('packages').querySelector('summary .hide-btn'));
  await panel.click(searchButton());
  assert.equal(row('ui'), undefined);
  assert.equal(folderGroup('packages') !== undefined, true);
});

test('panel: the repo list waits for a Japanese conversion to end', async () => {
  await panel.click(searchButton());
  const before = listed();
  const view = panel.document.defaultView!;
  const box = searchBox()!;
  box.value = 'infra';
  box.dispatchEvent(new view.InputEvent('input', { bubbles: true, isComposing: true }));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(listed(), before);
  box.dispatchEvent(new view.CompositionEvent('compositionend', { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(listed(), ['infra']);
});
