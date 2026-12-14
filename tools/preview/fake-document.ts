import { SHOT_DIFF } from './shot-fixtures';
import { applyTheme } from './theme';

applyTheme(new URLSearchParams(location.search).get('theme') !== 'light');

Object.assign(globalThis, {
  orca: {
    document: {
      session: async () => ({ value: JSON.stringify(SHOT_DIFF), readOnly: true, onReplace: () => {} }),
    },
  },
});
