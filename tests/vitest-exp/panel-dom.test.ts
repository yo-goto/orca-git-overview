import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll as after, beforeAll as before, beforeEach, test } from 'vitest';

import { mountPanel, type MountedPanel } from '../panel-harness';

const ROOT = '/Users/dev/work';
const API = `${ROOT}/api`;

let panel: MountedPanel;
before(async () => {
  panel = await mountPanel(Window, 'changes', {
    'file.stage': () => ({ ok: true }),
    'repo.commit': () => ({ ok: true }),
  });
});
beforeEach(() => {
  panel.calls.length = 0;
});
after(() => panel.close());

const commitButton = (): HTMLButtonElement | null => panel.document.querySelector('.commit-box button');
const commitBox = (): HTMLTextAreaElement | null => panel.document.querySelector('#commit-msg');

test('panel: "Stage all" stages every unstaged and untracked file, then rereads only that repo', async () => {
  await panel.pick('api');
  panel.calls.length = 0;
  await panel.click(panel.document.querySelector('button[aria-label="Stage all"]'));
  const [req] = panel.requests('file.stage') as { path: string; op: string; files: string[] }[];
  assert.deepEqual(
    { ...req!, files: new Set(req!.files) },
    {
      path: API,
      op: 'stage',
      files: new Set(['src/auth/session.ts', 'src/routes/login.ts', 'src/legacy/cookie.ts', 'docs/auth.md']),
    },
  );
  assert.equal(panel.requests('file.stage').length, 1);
  assert.deepEqual(panel.requests('repo.status'), [{ path: API }]);
  assert.deepEqual(panel.requests('repo.files'), [{ path: API }]);
  assert.deepEqual(panel.requests('repos.list'), []);
});

test('panel: "Unstage all" unstages every staged file', async () => {
  await panel.pick('api');
  panel.calls.length = 0;
  await panel.click(panel.document.querySelector('button[aria-label="Unstage all"]'));
  assert.deepEqual(panel.requests('file.stage'), [
    { path: API, op: 'unstage', files: ['src/auth/refresh.ts', 'src/auth/token.test.ts'] },
  ]);
});

test('panel: an empty message is not committed and asks for one', async () => {
  await panel.pick('api');
  await panel.type(commitBox(), '   ');
  await panel.click(commitButton());
  assert.deepEqual(panel.requests('repo.commit'), []);
  assert.match(panel.document.body.textContent ?? '', /Enter a commit message\./);
});

test('panel: commit sends the typed message and clears the box', async () => {
  await panel.pick('api');
  await panel.type(commitBox(), 'feat: refresh tokens');
  await panel.click(commitButton());
  assert.deepEqual(panel.requests('repo.commit'), [{ path: API, message: 'feat: refresh tokens' }]);
  assert.equal(commitBox()?.value, '');
});

test('panel: with nothing staged, commit stays enabled and says why instead of committing', async () => {
  await panel.pick('infra');
  assert.equal(commitButton()?.disabled, false);
  assert.equal(commitButton()?.title, 'Nothing staged');
  await panel.type(commitBox(), 'chore: tidy');
  await panel.click(commitButton());
  assert.deepEqual(panel.requests('repo.commit'), []);
  assert.match(panel.document.body.textContent ?? '', /Nothing staged: stage changes to commit\./);
});

test('panel: picking a repo loads its files and remembers it', async () => {
  await panel.pick('web');
  assert.deepEqual(panel.requests('repo.files').at(-1), { path: `${ROOT}/web` });
  await new Promise((r) => setTimeout(r, 300));
  assert.equal((panel.storage.get('view') as { selected: string }).selected, `${ROOT}/web`);
});
