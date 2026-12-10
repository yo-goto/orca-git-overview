import functional from 'eslint-plugin-functional';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig({
  files: ['core/**/*.ts'],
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
  },
});
