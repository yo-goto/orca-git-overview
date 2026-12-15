import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// a minute of margin keeps the rendering delay from rounding down to the unit below
const ago = (ms: number): number => Date.now() - ms - MINUTE / 2;

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'branches', {
    'repo.branches': () => ({
      branches: [
        { name: 'newest', remote: false, current: true, track: '[ahead 1]', at: ago(3 * HOUR) },
        { name: 'older', remote: false, current: false, track: '', at: ago(2 * DAY) },
        { name: 'untimed', remote: false, current: false, track: '' },
        { name: 'origin/older', remote: true, current: false, track: '', at: ago(HOUR) },
      ],
    }),
  });
  await panel.pick('api');
  const remote = [...panel.document.querySelectorAll('details')].find(
    (d) => d.querySelector(':scope > summary .stitle')?.textContent === 'Remote',
  );
  await panel.click(remote?.querySelector(':scope > summary') ?? null);
});
afterAll(() => panel.close());

const row = (name: string): Element | undefined =>
  [...panel.document.querySelectorAll('details .row')].find((r) => r.querySelector('.title')?.textContent === name);
const desc = (name: string): string | undefined => row(name)?.querySelector('.desc')?.textContent ?? undefined;

test('branches: a row says how long ago its last commit was, after the current mark and the tracking state', () => {
  assert.equal(desc('newest'), 'current · [ahead 1] · 3 hours ago');
  assert.equal(desc('older'), '2 days ago');
  assert.equal(desc('origin/older'), '1 hour ago');
});

test('branches: a branch without a time shows nothing for it', () => {
  assert.equal(desc('untimed'), '');
  assert.equal(row('untimed')?.getAttribute('title'), null);
});

test('branches: the exact date is in the tooltip of a row that has a time', () => {
  assert.match(row('older')?.getAttribute('title') ?? '', /^\d{2} \w{3} \d{4}/);
});

test('branches: the rows keep the order the worker sent, local ones before remote ones', () => {
  const names = [...panel.document.querySelectorAll('details')]
    .filter((d) => ['Local', 'Remote'].includes(d.querySelector(':scope > summary .stitle')?.textContent ?? ''))
    .flatMap((d) => [...d.querySelectorAll('.row .title')].map((e) => e.textContent));
  assert.deepEqual(names, ['newest', 'older', 'untimed', 'origin/older']);
});
