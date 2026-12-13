import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll as after, beforeAll as before, test } from 'vitest';

import { mountPanel, type MountedPanel } from '../panel-harness';

let panel: MountedPanel;
before(async () => {
  panel = await mountPanel(Window, 'explorer');
});
after(() => panel.close());

const CONTROLS = 'button, [role="button"], [tabindex], a[href], input:not([type="hidden"]), select, textarea';

const accessibleName = (el: Element): string =>
  (
    el.getAttribute('aria-label') ??
    (el.getAttribute('aria-labelledby') === null
      ? undefined
      : el.getAttribute('aria-labelledby') === ''
        ? ''
        : panel.document.getElementById(el.getAttribute('aria-labelledby') ?? '')?.textContent) ??
    (el.matches('input, select, textarea') ? (el.closest('label')?.textContent ?? '') : el.textContent) ??
    ''
  ).trim() || (el.getAttribute('placeholder') ?? el.getAttribute('title') ?? '').trim();

const unnamed = (): string[] =>
  [...panel.document.querySelectorAll(CONTROLS)]
    .filter((el) => !accessibleName(el))
    .map((el) => el.outerHTML.slice(0, 120));

for (const tab of ['Explorer', 'Bookmarks', 'Changes', 'Branches', 'Graph']) {
  test(`a11y: every control on the ${tab} tab has an accessible name`, async () => {
    await panel.pick('api');
    await panel.click(panel.document.querySelector(`.tabs button[aria-label="${tab}"]`));
    assert.deepEqual(unnamed(), []);
  });
}

test('a11y: every control in the commit detail has an accessible name', async () => {
  await panel.pick('api');
  await panel.click(panel.document.querySelector('.tabs button[aria-label="Graph"]'));
  await panel.click(panel.document.querySelector('.grow:not(.unc)'));
  assert.ok(panel.document.querySelector('[aria-label="Close detail"]'));
  assert.deepEqual(unnamed(), []);
});
