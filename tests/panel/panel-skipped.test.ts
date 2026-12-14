import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import type { SkippedRepo } from '../../src/protocol/protocol';

import { SCENARIOS } from '../../tools/preview/fixtures';

import { mountPanel, type MountedPanel } from './panel-harness';

const scan = SCENARIOS.changes.handlers['repos.list']!(undefined);
let listed = scan;

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'changes', {
    'repos.list': () => listed,
    'trust.add': () => ({ ok: true }),
  });
});
afterAll(() => panel.close());

const notice = (): Element | null => panel.document.querySelector('.notice.warn');
const chip = (): HTMLElement | null => panel.document.querySelector('.skip-btn');
const dismiss = (): Element | null => panel.document.querySelector('.notice.warn button[aria-label="Dismiss"]');
const rescan = (): Promise<void> => panel.click(panel.document.querySelector('button[aria-label="Refresh all repos"]'));
const trustButtons = (): HTMLElement[] => [...panel.document.querySelectorAll<HTMLElement>('.trust-btn')];

test('panel: dismissing the skipped notice leaves a counter, and a rescan keeps it dismissed', async () => {
  assert.match(notice()?.textContent ?? '', /Skipped 2 repositories/);
  await panel.click(dismiss());
  assert.equal(notice(), null);
  assert.equal(chip()?.textContent, '2');
  assert.match(chip()?.getAttribute('aria-label') ?? '', /^2 skipped/);
  assert.ok(chip()?.closest('.pane-repos > .pane-head'));
  assert.equal(chip()?.getAttribute('aria-expanded'), 'false');
  await rescan();
  assert.equal(notice(), null);
  assert.equal((panel.storage.get('skipSeen') as string[]).length, 2);
});

test('panel: the counter opens the list again, Trust works from it, and the counter closes it', async () => {
  await panel.click(chip());
  assert.match(notice()?.textContent ?? '', /vendor-sdk: not trusted yet/);
  assert.match(notice()?.textContent ?? '', /tools: .*core\.fsmonitor/);
  panel.calls.length = 0;
  await panel.click(trustButtons().find((b) => b.textContent === 'Trust') ?? null);
  assert.deepEqual(panel.requests('trust.add'), [{ path: '/Users/dev/vendor-sdk' }]);
  await panel.click(chip());
  assert.equal(notice(), null);
});

test('panel: a repository skipped for a new reason opens the notice by itself', async () => {
  const changed: SkippedRepo[] = scan.skipped.map((r) =>
    r.name === 'vendor-sdk' ? { ...r, reason: 'risky-config', detail: 'diff.external' } : r,
  );
  listed = { ...scan, skipped: changed };
  await rescan();
  assert.match(notice()?.textContent ?? '', /diff\.external/);
  await panel.click(dismiss());
  assert.equal(notice(), null);
});

test('panel: with everything skipped and dismissed, the folder can still be trusted from the empty list', async () => {
  listed = { ...scan, repos: [], skipped: [scan.skipped[0]!] };
  await rescan();
  assert.equal(notice(), null);
  assert.deepEqual(
    trustButtons().map((b) => b.textContent),
    ['Trust work'],
  );
  await panel.click(chip());
  assert.deepEqual(
    trustButtons().map((b) => b.textContent),
    ['Trust work', 'Trust'],
  );
});

test('panel: with nothing skipped there is no counter', async () => {
  listed = { ...scan, skipped: [] };
  await rescan();
  assert.equal(chip(), null);
  assert.equal(notice(), null);
});
