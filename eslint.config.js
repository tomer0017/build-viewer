import js from '@eslint/js';
import hooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';

export default defineConfig(
  globalIgnores(['dist/', 'public/', 'test-results/', 'playwright-report/']),
  js.configs.recommended,
  ts.configs.recommended,
  { files: ['src/**'], extends: [hooks.configs.flat.recommended], languageOptions: { globals: globals.browser } },
  { files: ['**/*.mjs', 'scripts/**', 'deploy/**', 'tests/**', '*.config.*'], languageOptions: { globals: globals.node } },
  // Parts of this script run inside the page it photographs.
  { files: ['scripts/brand/social.mjs'], languageOptions: { globals: globals.browser } },
);
