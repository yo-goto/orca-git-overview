import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { test, vi } from 'vitest';

// panel-harness は mounted のフラグを持つので、harness ごと読み直す
const mount = async (scenario: 'changes' | 'graph') => {
  vi.resetModules();
  const { mountPanel } = await import('../panel-harness');
  return mountPanel(Window, scenario);
};

const names = (doc: Document) => [...doc.querySelectorAll('.item.repo .fname')].map((e) => e.textContent);

test('remount: a second panel in the same file starts fresh', async () => {
  const first = await mount('changes');
  await first.pick('web');
  const firstCalls = first.calls.length;
  await first.close();

  const second = await mount('changes');
  assert.notEqual(second.document, first.document);
  assert.ok(names(second.document).includes('api'));
  await second.pick('api');
  assert.ok(second.requests('repo.files').length > 0);
  assert.equal(first.calls.length, firstCalls);
  await second.close();
});
