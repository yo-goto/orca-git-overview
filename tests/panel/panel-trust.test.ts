import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import { SCENARIOS } from '../../tools/preview/fixtures';

import { mountPanel, type MountedPanel } from './panel-harness';

const PATH = '/Users/dev/work/api';
let panel: MountedPanel;
let revoked = false;
let fail = true;
let lateScan: ((value: unknown) => void) | undefined;
let holdScan = false;
const scan = () => {
  const base = SCENARIOS.changes.handlers['repos.list']!();
  return {
    ...base,
    repos: revoked ? base.repos.filter((r) => r.path !== PATH) : base.repos,
    skipped: revoked
      ? [{ name: 'api', path: PATH, reason: 'trust-revoked', detail: PATH, revocation: { scope: 'tree', path: PATH } }]
      : [],
  };
};

beforeAll(async () => {
  panel = await mountPanel(Window, 'changes', {
    'repos.list': () => {
      if (holdScan) {
        holdScan = false;
        return new Promise((resolve) => {
          lateScan = resolve;
        });
      }
      return scan();
    },
    'trust.revoke': () => {
      if (fail) return { ok: false, error: 'could not save trust settings' };
      revoked = true;
      return { ok: true, paths: [PATH] };
    },
    'trust.add': () => {
      revoked = false;
      return { ok: true };
    },
  });
});
afterAll(() => panel.close());

const action = (label: string): Element | null =>
  [...panel.document.querySelectorAll('button')].find((b) => b.textContent === label) ?? null;
const ask = async () => {
  const row = [...panel.document.querySelectorAll('.row.repo')].find(
    (r) => r.querySelector('.fname')?.textContent === 'api',
  );
  await panel.click(row?.querySelector('[aria-label="Repository actions"]') ?? null);
  await panel.click(action('Untrust…'));
};

test('Untrust asks for a scope and Cancel sends no mutation request', async () => {
  await ask();
  assert.equal(panel.document.querySelectorAll('select[aria-label="Trust revocation scope"] option').length, 3);
  await panel.click(action('Cancel'));
  assert.deepEqual(panel.requests('trust.revoke'), []);
});

test('save failure keeps the dialog and repository, and lets the user retry', async () => {
  await ask();
  await panel.click(action('Untrust'));
  assert.match(panel.document.querySelector('[role="dialog"]')?.textContent ?? '', /could not save trust settings/);
  assert.ok([...panel.document.querySelectorAll('.row.repo .fname')].some((r) => r.textContent === 'api'));
  assert.equal(panel.document.querySelector<HTMLButtonElement>('[role="dialog"] .danger')?.disabled, false);
  await panel.click(action('Cancel'));
});

test('subtree revocation clears detail and a late scan cannot restore it; Trust again restores the rule explicitly', async () => {
  await panel.pick('api');
  holdScan = true;
  await panel.click(panel.document.querySelector('[aria-label="Refresh all repos"]'));
  assert.ok(lateScan);
  const stale = scan();
  fail = false;
  await ask();
  await panel.choose(panel.document.querySelector('select[aria-label="Trust revocation scope"]'), 'tree');
  await panel.click(action('Untrust'));
  assert.deepEqual(panel.requests('trust.revoke').at(-1), { path: PATH, scope: 'tree' });
  lateScan(stale);
  for (let n = 0; n < 30; n++) await new Promise((r) => setTimeout(r, 0));
  assert.equal(
    [...panel.document.querySelectorAll('.row.repo .fname')].some((r) => r.textContent === 'api'),
    false,
  );
  assert.match(panel.document.body.textContent ?? '', /Select a repo/);
  await panel.click(action('Trust again…'));
  assert.match(panel.document.querySelector('[role="dialog"]')?.textContent ?? '', /entire scope/);
  await panel.click(action('Trust again'));
  assert.deepEqual(panel.requests('trust.add').at(-1), { path: PATH, restore: { scope: 'tree', path: PATH } });
  assert.ok([...panel.document.querySelectorAll('.row.repo .fname')].some((r) => r.textContent === 'api'));
});
