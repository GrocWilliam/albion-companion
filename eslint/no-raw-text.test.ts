import { describe, expect, test } from 'bun:test';
import { ESLint } from 'eslint';
import svelte from 'eslint-plugin-svelte';
import { resolve } from 'node:path';
import noRawText from './no-raw-text.js';

const ROOT = resolve(import.meta.dir, '..');

// The rule alone, on the Svelte parser: the repository config adds a TS project service that only
// accepts files present on disk, so a virtual file would fail to parse there.
const eslint = new ESLint({
  cwd: ROOT,
  overrideConfigFile: true,
  overrideConfig: [
    ...svelte.configs.base,
    {
      files: ['**/*.svelte'],
      plugins: { local: { rules: { 'no-raw-text': noRawText } } },
      rules: { 'local/no-raw-text': 'error' },
    },
  ],
});

async function rawTextErrors(source: string): Promise<string[]> {
  const [result] = await eslint.lintText(source, { filePath: resolve(ROOT, 'src/routes/raw-text-check.svelte') });
  const fatal = result?.messages.find((m) => m.fatal);
  if (fatal) throw new Error(fatal.message);
  return (result?.messages ?? []).filter((m) => m.ruleId === 'local/no-raw-text').map((m) => m.message);
}

describe('local/no-raw-text', () => {
  test('is enabled as an error on .svelte files by the repository config', async () => {
    const config = await new ESLint({ cwd: ROOT }).calculateConfigForFile(resolve(ROOT, 'src/routes/+page.svelte'));
    expect(config.rules['local/no-raw-text']).toEqual([2]);
  });

  test('flags text typed in the markup', async () => {
    expect(await rawTextErrors('<h1>Albion Companion</h1>\n')).toHaveLength(1);
  });

  test('flags literal user-facing attributes', async () => {
    expect(await rawTextErrors('<img src="/a.png" alt="A sword" />\n')).toHaveLength(1);
    expect(await rawTextErrors('<input placeholder="Search" />\n')).toHaveLength(1);
  });

  test('accepts messages, punctuation, comments, scripts and non-text attributes', async () => {
    const source = [
      '<script lang="ts">',
      "  import { m } from '$lib/paraglide/messages';",
      "  const label = 'not markup';",
      '</script>',
      '',
      '<!-- a comment -->',
      '<h1 class="text-2xl" data-testid="home-title">{m.common_app_name()} · {label}</h1>',
      '<img src="/a.png" alt={m.common_app_name()} />',
      '',
    ].join('\n');
    expect(await rawTextErrors(source)).toEqual([]);
  });
});
