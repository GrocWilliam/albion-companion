// Every text/background pair the components use (#151): listed in contrast-pairs.ts and AA once the text
// opacity is blended over the background.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { extractColorPairs } from './color-pairs';
import { blend, contrastRatio } from './contrast';
import { contrastPairs } from './contrast-pairs';
import { colors } from './tokens';

const ROOT = join(import.meta.dir, '../../..');

const files = [...[...new Bun.Glob('src/**/*.svelte').scanSync({ cwd: ROOT })].sort(), 'src/app.html'];

describe('colour pairs used by the components', () => {
  test('the scan finds the sources', () => {
    for (const f of ['src/lib/ui/Card.svelte', 'src/lib/ui/Button.svelte', 'src/lib/ui/Header.svelte']) {
      expect(files).toContain(f);
    }
  });

  for (const file of files) {
    test(`${file}: every pair is listed and passes AA`, () => {
      const failures: string[] = [];
      for (const p of extractColorPairs(readFileSync(join(ROOT, file), 'utf8'))) {
        const listed = contrastPairs.find((r) => r.fg === p.fg && r.bg === p.bg);
        const ratio = contrastRatio(blend(colors[p.fg], colors[p.bg], p.alpha), colors[p.bg]);
        const what = `${file}: ${p.fg}/${p.bg} alpha ${p.alpha} ratio ${ratio.toFixed(2)}`;
        if (!listed) failures.push(`${what} (not in contrast-pairs.ts)`);
        else if (ratio < (listed.large ? 3 : 4.5)) failures.push(`${what} (needs ${listed.large ? 3 : 4.5})`);
      }
      expect(failures).toEqual([]);
    });
  }

  test('Card, Button and Header each contribute a pair', () => {
    for (const f of ['Card', 'Button', 'Header']) {
      const pairs = extractColorPairs(readFileSync(join(ROOT, `src/lib/ui/${f}.svelte`), 'utf8'));
      expect({ f, found: pairs.length > 0 }).toEqual({ f, found: true });
    }
  });
});

describe('contrast registry', () => {
  test('every registered pair of the theme passes AA', () => {
    for (const p of contrastPairs) {
      const ratio = contrastRatio(colors[p.fg], colors[p.bg]);
      expect({ p, ok: ratio >= (p.large ? 3 : 4.5) }).toEqual({ p, ok: true });
    }
  });
});
