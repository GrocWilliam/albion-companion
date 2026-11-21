import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { colors } from './tokens';
import { contrastRatio } from './contrast';
import { contrastPairs } from './contrast-pairs';

describe('contrastRatio', () => {
  test('black on white is 21', () => expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 2));
  test('same color is 1', () => expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5));
});

describe('contrast pairs', () => {
  for (const p of contrastPairs) {
    test(`${p.fg} on ${p.bg} reaches AA`, () => {
      expect(contrastRatio(colors[p.fg], colors[p.bg])).toBeGreaterThanOrEqual(p.large ? 3 : 4.5);
    });
  }
});

describe('app.css', () => {
  const css = readFileSync(new URL('../../app.css', import.meta.url), 'utf8');
  for (const [name, hex] of Object.entries(colors)) {
    test(`@theme declares --color-${name}`, () => {
      const m = new RegExp(`--color-${name}\\s*:\\s*(#[0-9a-f]{6})\\s*;`, 'i').exec(css);
      expect(m?.[1].toLowerCase()).toBe(hex.toLowerCase());
    });
  }
  test('has no light-mode rule', () => expect(css).not.toMatch(/prefers-color-scheme:\s*light/));
});
