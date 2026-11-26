import { describe, expect, test } from 'bun:test';
import { extractColorPairs } from './color-pairs';
import { blend } from './contrast';

const keys = (src: string) =>
  extractColorPairs(src)
    .map((p) => `${p.fg}/${p.bg}@${p.alpha}`)
    .sort();

describe('extractColorPairs', () => {
  test('plain text colour on the body', () => {
    expect(extractColorPairs('<p class="text-mist text-sm">x</p>')).toEqual([{ fg: 'mist', bg: 'ink', alpha: 1 }]);
  });

  test('enclosing background and text alpha', () => {
    expect(extractColorPairs('<div class="bg-iron p-4"><span class="text-gold/80">x</span></div>')).toEqual([
      { fg: 'gold', bg: 'iron', alpha: 0.8 },
    ]);
  });

  test('variant-prefixed text colours on the own background', () => {
    expect(keys('<button class="bg-gold text-ink hover:text-iron">x</button>')).toEqual(['ink/gold@1', 'iron/gold@1']);
    expect(keys('<a class="bg-ink focus-visible:text-ember">x</a>')).toEqual(['ember/ink@1']);
  });

  test('translucent backgrounds are skipped, the nearest opaque one wins', () => {
    expect(
      keys('<div class="bg-iron"><div class="bg-parchment/10"><p class="text-parchment">x</p></div></div>'),
    ).toEqual(['parchment/iron@1']);
    expect(keys('<div class="bg-iron"><section class="bg-gold"><p class="text-ink">x</p></section></div>')).toEqual([
      'ink/gold@1',
    ]);
  });

  test('closed elements no longer give their background', () => {
    expect(keys('<div class="bg-iron"><br><img src="a"/></div><p class="text-mist">x</p>')).toEqual(['mist/ink@1']);
  });

  test('Card children: scroll is parchment, the default is iron', () => {
    expect(keys('<Card variant="scroll"><p class="text-ink">x</p></Card>')).toEqual(['ink/parchment@1']);
    expect(keys('<Card><p class="text-mist">x</p></Card>')).toEqual(['mist/iron@1']);
  });

  test('non-colour and unknown text classes are ignored', () => {
    expect(extractColorPairs('<p class="text-2xl text-left text-red-500">x</p>')).toEqual([]);
  });

  test('duplicates are returned once per (fg, bg, alpha)', () => {
    expect(keys('<p class="text-mist">a</p><p class="text-mist text-sm">b</p><p class="text-mist/60">c</p>')).toEqual([
      'mist/ink@0.6',
      'mist/ink@1',
    ]);
  });

  test('ternary branches pair with their own background first', () => {
    const src = `<div class="bg-iron"><p class="p-2 {on ? 'bg-parchment text-ink' : 'text-parchment'}">x</p></div>`;
    expect(keys(src)).toEqual(['ink/parchment@1', 'parchment/iron@1']);
  });

  test('script constants named in a class are resolved, others count as top level', () => {
    const src = `<script lang="ts">
  const v = { a: 'bg-gold text-ink', b: 'text-mist' };
  const link = 'text-parchment hover:text-gold';
  const unused = 'text-emerald';
</script>
<header class="bg-iron"><a class="{link} text-xl" href="/">x</a><button class={v[k]}>y</button></header>`;
    expect(keys(src)).toEqual(['emerald/ink@1', 'gold/iron@1', 'ink/gold@1', 'mist/iron@1', 'parchment/iron@1']);
  });

  test('braces, comments, script and style content do not open elements', () => {
    const src = `<style>.a { color: red }</style><!-- <div class="bg-gold"> -->{#if a < b}<p class="text-gold">x</p>{/if}`;
    expect(keys(src)).toEqual(['gold/ink@1']);
  });
});

describe('blend', () => {
  test('alpha 1 is the foreground, 0 the background', () => {
    expect(blend('#D4A73A', '#14110F', 1)).toBe('#D4A73A');
    expect(blend('#D4A73A', '#14110F', 0)).toBe('#14110F');
    expect(blend('#FFFFFF', '#000000', 0.5)).toBe('#808080');
  });
});
