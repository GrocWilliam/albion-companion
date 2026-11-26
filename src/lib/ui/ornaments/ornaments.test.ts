import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

describe('ornaments', () => {
  for (const f of ['Flourish', 'Corner', 'MapBackground']) {
    test(`${f}: decorative inline svg, CC0, no hex colour`, () => {
      const src = readFileSync(new URL(`./${f}.svelte`, import.meta.url), 'utf8');
      expect(src).toContain('aria-hidden="true"');
      expect(src).toContain('CC0');
      expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    });
  }
});
