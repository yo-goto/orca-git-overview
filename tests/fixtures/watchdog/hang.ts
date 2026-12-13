import { test } from 'vitest';

test('never yields', () => {
  for (;;) {}
});
