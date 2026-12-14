import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import { SCENARIOS } from '../tools/preview/fixtures';

import { mountPanel, type MountedPanel } from './panel-harness';

let panel: MountedPanel;
const scan = SCENARIOS.conflict.handlers['repos.list']!();
let repos = scan.repos;
beforeAll(async () => {
  panel = await mountPanel(Window, 'conflict', { 'repos.list': () => ({ ...scan, repos }) });
});
afterAll(() => panel.close());

const summary = () => panel.document.querySelector('.summary')!;
const labels = () => [...summary().children].map((el) => el.textContent);
const refresh = () => panel.click(panel.document.querySelector('button[aria-label="Refresh all repos"]'));
const hide = (name: string) =>
  panel.click(
    [...panel.document.querySelectorAll('.row.repo')]
      .find((el) => el.querySelector('.fname')?.textContent === name)!
      .querySelector('.hide-btn'),
  );

test('panel summary: counts repos with exceptions, independently of the changes filter', async () => {
  assert.deepEqual(labels(), ['7 repos', '1 unreadable', '1 in conflict']);
  assert.equal(summary().querySelector('.summary-total')!.classList.contains('chip'), false);
  await panel.click(panel.document.querySelector('input[type="checkbox"]'));
  assert.deepEqual(labels(), ['7 repos', '1 unreadable', '1 in conflict']);
  await panel.click(panel.document.querySelector('input[type="checkbox"]'));
});

test('panel summary: hiding exception repos removes them from every count', async () => {
  await hide('infra');
  assert.deepEqual(labels(), ['6 repos', '1 unreadable']);
  await hide('legacy');
  assert.deepEqual(labels(), ['5 repos']);
  assert.equal(summary().querySelectorAll('.chip').length, 0);
});

test('panel summary: one or zero repos has only a plain total', async () => {
  repos = scan.repos.filter((r) => r.name === 'docs');
  await refresh();
  assert.deepEqual(labels(), ['1 repo']);
  repos = [];
  await refresh();
  assert.deepEqual(labels(), ['0 repos']);
});
