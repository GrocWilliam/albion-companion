// #151 criteria: extractColorPairs (src/lib/ui/color-pairs.ts), the source scan contrast-usage.test.ts, the registry
// contrast-pairs.ts, the imports of color-pairs.ts and make unit. No server, browser or network.
import { describe, expect, test } from 'bun:test';
import {
  blend,
  bunTest,
  colorPairsImports,
  extractColorPairs,
  frozenUs5ContrastTests,
  pairKeys,
  resolveColorPairsImport,
  runMakeUnit,
  scannedSources,
  sourceOf,
} from '../support/color-pairs.ts';
import { contrastPairs, contrastRatio, tokenColors } from '../support/ui.ts';

describe('extractColorPairs', () => {
  test('given <p class="text-mist text-sm">, it returns [{fg:mist, bg:ink, alpha:1}]', async () => {
    expect(await extractColorPairs('<p class="text-mist text-sm">x</p>')).toEqual([
      { fg: 'mist', bg: 'ink', alpha: 1 },
    ]);
  });

  test('given a text-gold/80 span inside a bg-iron div, it returns [{fg:gold, bg:iron, alpha:0.8}]', async () => {
    expect(await extractColorPairs('<div class="bg-iron p-4"><span class="text-gold/80">x</span></div>')).toEqual([
      { fg: 'gold', bg: 'iron', alpha: 0.8 },
    ]);
  });

  test('given a bg-gold text-ink hover:text-iron button, it returns ink/gold and iron/gold', async () => {
    const pairs = await extractColorPairs('<button class="bg-gold text-ink hover:text-iron">x</button>');
    expect(pairKeys(pairs)).toEqual(pairKeys([
      { fg: 'ink', bg: 'gold', alpha: 1 },
      { fg: 'iron', bg: 'gold', alpha: 1 },
    ]));
  });

  test('given a focus-visible:text-ember variant, it returns the ember pair on the element background', async () => {
    const pairs = await extractColorPairs('<a class="bg-ink text-parchment focus-visible:text-ember">x</a>');
    expect(pairKeys(pairs)).toEqual(pairKeys([
      { fg: 'parchment', bg: 'ink', alpha: 1 },
      { fg: 'ember', bg: 'ink', alpha: 1 },
    ]));
  });

  test('given a translucent bg-parchment/10 between bg-iron and the text, it returns [{fg:parchment, bg:iron, alpha:1}]', async () => {
    const source = '<div class="bg-iron"><div class="bg-parchment/10"><p class="text-parchment">x</p></div></div>';
    expect(await extractColorPairs(source)).toEqual([{ fg: 'parchment', bg: 'iron', alpha: 1 }]);
  });

  test('given the nearest enclosing opaque background, it is chosen over an outer one', async () => {
    const source = '<div class="bg-iron"><section class="bg-gold"><p class="text-ink">x</p></section></div>';
    expect(await extractColorPairs(source)).toEqual([{ fg: 'ink', bg: 'gold', alpha: 1 }]);
  });

  test('given <Card variant="scroll"><p class="text-ink">, it returns [{fg:ink, bg:parchment, alpha:1}]', async () => {
    expect(await extractColorPairs('<Card variant="scroll"><p class="text-ink">x</p></Card>')).toEqual([
      { fg: 'ink', bg: 'parchment', alpha: 1 },
    ]);
  });

  test('given <p class="text-2xl text-left"> (no colour class), it returns []', async () => {
    expect(await extractColorPairs('<p class="text-2xl text-left">x</p>')).toEqual([]);
  });

  test('given the same pair twice, it is returned once per (fg, bg, alpha)', async () => {
    const source = '<div><p class="text-mist">a</p><p class="text-mist text-sm">b</p><p class="text-mist/60">c</p></div>';
    expect(pairKeys(await extractColorPairs(source))).toEqual(pairKeys([
      { fg: 'mist', bg: 'ink', alpha: 1 },
      { fg: 'mist', bg: 'ink', alpha: 0.6 },
    ]));
  });
});

describe('contrast-usage.test.ts on the repository', () => {
  test('bun test src/lib/ui/contrast-usage.test.ts passes', async () => {
    expect((await bunTest('src/lib/ui/contrast-usage.test.ts')).code).toBe(0);
  });

  test('it checks at least one pair from each of Card.svelte, Button.svelte and Header.svelte', async () => {
    for (const file of ['src/lib/ui/Card.svelte', 'src/lib/ui/Button.svelte', 'src/lib/ui/Header.svelte']) {
      const pairs = await extractColorPairs(sourceOf(file));
      expect({ file, pairs: pairs.length > 0 }).toEqual({ file, pairs: true });
    }
  });

  test('every pair used in src/**/*.svelte and src/app.html is listed and its blended colour passes AA', async () => {
    const colors = await tokenColors();
    const registry = await contrastPairs();
    const failures: string[] = [];
    for (const file of scannedSources()) {
      for (const p of await extractColorPairs(sourceOf(file))) {
        const listed = registry.find((r) => r.fg === p.fg && r.bg === p.bg);
        const ratio = await contrastRatio(blend(colors[p.fg], colors[p.bg], p.alpha), colors[p.bg]);
        if (!listed) failures.push(`${file}: ${p.fg}/${p.bg} alpha ${p.alpha} not listed (ratio ${ratio.toFixed(2)})`);
        else if (ratio < (listed.large ? 3 : 4.5))
          failures.push(`${file}: ${p.fg}/${p.bg} alpha ${p.alpha} ratio ${ratio.toFixed(2)}`);
      }
    }
    expect(failures).toEqual([]);
  });
});

describe('contrast-pairs.ts', () => {
  test('it still lists the us-5 pairs, ink/parchment and ember/ink (large)', async () => {
    const listed = (await contrastPairs()).map((p) => `${p.fg}/${p.bg}`);
    for (const want of [
      'parchment/ink',
      'parchment/iron',
      'gold/ink',
      'gold/iron',
      'mist/ink',
      'mist/iron',
      'emerald/iron',
      'crimson/iron',
      'ink/gold',
      'ink/parchment',
      'ember/ink',
    ]) {
      expect(listed).toContain(want);
    }
    const ember = (await contrastPairs()).find((p) => p.fg === 'ember' && p.bg === 'ink');
    expect(ember?.large).toBe(true);
  });

  test('every listed pair reaches 4.5, or 3 when large', async () => {
    const colors = await tokenColors();
    for (const p of await contrastPairs()) {
      const ratio = await contrastRatio(colors[p.fg] ?? p.fg, colors[p.bg] ?? p.bg);
      expect({ pair: `${p.fg}/${p.bg}`, passes: ratio >= (p.large ? 3 : 4.5) }).toEqual({
        pair: `${p.fg}/${p.bg}`,
        passes: true,
      });
    }
  });

  test('the frozen us-5 contrast tests pass', async () => {
    expect((await frozenUs5ContrastTests()).code).toBe(0);
  });
});

describe('color-pairs.ts imports', () => {
  test('it imports nothing from lib/server and nothing outside src/lib/ui', () => {
    for (const spec of colorPairsImports()) {
      const target = resolveColorPairsImport(spec);
      expect({ spec, server: target.includes('lib/server') }).toEqual({ spec, server: false });
      expect({ spec, insideUi: target.startsWith('src/lib/ui/') }).toEqual({ spec, insideUi: true });
    }
  });
});

describe('make unit', () => {
  test('contrast-usage.test.ts is part of it and it passes', async () => {
    const { code, files } = await runMakeUnit();
    expect(files).toContain('src/lib/ui/contrast-usage.test.ts');
    expect(code).toBe(0);
  });
});
