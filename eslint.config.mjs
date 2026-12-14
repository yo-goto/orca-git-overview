import functional from 'eslint-plugin-functional';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

const SHELL_GLOBALS = [
  'document',
  'window',
  'navigator',
  'location',
  'localStorage',
  'sessionStorage',
  'fetch',
  'setTimeout',
  'setInterval',
  'requestAnimationFrame',
  'queueMicrotask',
  'performance',
  'process',
  'orca',
  'HTMLElement',
  'Node',
  // Reaches every name above, and Date.now / Math.random, past the other rules.
  'globalThis',
  'Promise',
];

export default defineConfig({
  files: ['src/core/**/*.ts'],
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
  },
  plugins: { functional },
  rules: {
    'functional/no-let': 'error',
    'functional/immutable-data': 'error',
    'functional/prefer-immutable-types': ['error', { enforcement: 'ReadonlyDeep', ignoreInferredTypes: true }],
    'functional/no-classes': 'error',
    'functional/no-loop-statements': 'error',
    'functional/no-throw-statements': 'error',
    'no-restricted-globals': [
      'error',
      ...SHELL_GLOBALS.map((name) => ({ name, message: 'core/ is pure: do this in the shell and pass the result in.' })),
    ],
    'no-restricted-properties': [
      'error',
      { object: 'Date', property: 'now', message: 'core/ is pure: pass the time in.' },
      { object: 'Math', property: 'random', message: 'core/ is pure: pass the random value in.' },
    ],
    'no-restricted-syntax': [
      'error',
      { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: 'core/ is pure: pass the time in.' },
      { selector: "CallExpression[callee.name='Date']", message: 'core/ is pure: pass the time in.' },
      { selector: ':function[async=true], AwaitExpression', message: 'core/ is synchronous: await in the shell.' },
      { selector: 'TSTypeReference[typeName.name=/^Promise(Like)?$/]', message: 'core/ is synchronous: await in the shell.' },
    ],
  },
});
