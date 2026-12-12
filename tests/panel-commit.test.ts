import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { SCENARIOS } from '../tools/preview/fixtures';

import { mountPanel, type MountedPanel } from './panel-harness';

type Gate = { readonly wait: Promise<void>; readonly open: () => void };

const gate = (): Gate => {
  let open = (): void => {};
  const wait = new Promise<void>((r) => {
    open = r;
  });
  return { wait, open };
};

let commitGate: Gate | undefined;
let scanGate: Gate | undefined;

const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};

let panel: MountedPanel;
before(async () => {
  panel = await mountPanel(Window, 'changes', {
    'repo.commit': async () => {
      await commitGate?.wait;
      return { ok: true };
    },
    'repos.list': async () => {
      await scanGate?.wait;
      return SCENARIOS.changes.handlers['repos.list']!(undefined);
    },
  });
});
after(() => panel.close());

const commitButton = (): HTMLButtonElement | null => panel.document.querySelector('.commit-box button');
const commitBox = (): HTMLTextAreaElement | null => panel.document.querySelector('#commit-msg');

test('panel: the commit button is dimmed from the click until the rescan after the commit ends', async () => {
  await panel.pick('api');
  assert.equal(commitButton()?.disabled, false);

  commitGate = gate();
  scanGate = gate();
  await panel.type(commitBox(), 'feat: refresh tokens');
  await panel.click(commitButton());
  assert.equal(commitButton()?.disabled, true, 'dimmed while git commit runs');
  assert.equal(commitButton()?.textContent, 'Committing...');

  commitGate.open();
  await settle();
  assert.equal(commitButton()?.disabled, true, 'still dimmed while the repositories are rescanned');

  scanGate.open();
  await settle();
  assert.equal(commitButton()?.disabled, false, 'bright again once the rescan is done');
  assert.equal(commitButton()?.textContent, 'Commit');
});
