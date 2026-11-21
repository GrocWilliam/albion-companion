import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import ts from 'typescript-eslint';
import noRawText from './eslint/no-raw-text.js';
import svelteConfig from './svelte.config.js';

export default ts.config(
  // tests/acceptance/ is frozen (owned by the tester agent): not linted.
  {
    ignores: [
      'node_modules/',
      'build/',
      '.svelte-kit/',
      '.cache/',
      'drizzle/',
      'src/lib/paraglide/',
      'project.inlang/cache/',
      'tests/acceptance/',
    ],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  ...svelte.configs.recommended,
  prettier,
  ...svelte.configs.prettier,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },
  {
    files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
    languageOptions: {
      parserOptions: { projectService: true, extraFileExtensions: ['.svelte'], parser: ts.parser, svelteConfig },
    },
  },
  {
    // No hard-coded UI text: every string shown to users is a Paraglide message.
    files: ['**/*.svelte'],
    plugins: { local: { rules: { 'no-raw-text': noRawText } } },
    rules: { 'local/no-raw-text': 'error' },
  },
);
