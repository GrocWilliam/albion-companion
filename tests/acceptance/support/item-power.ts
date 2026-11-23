// Pure item power formula (src/lib/calc/itemPower.ts): the call and reads of its source. Actions and reads only: the
// expected values stay in the frozen tests. The module is loaded through a computed path so svelte-check does not tie
// these helpers to its exact types (same as support/craft.ts).
import { readRepoFile, ROOT } from './repo.ts';

export const ITEM_POWER_MODULE = 'src/lib/calc/itemPower.ts';

type ItemPowerModule = { itemPower: (tier: number, enchantment: number, quality: number) => number };

async function powerModule(): Promise<ItemPowerModule> {
  return (await import(`${ROOT}/${ITEM_POWER_MODULE}`)) as ItemPowerModule;
}

/** itemPower(tier, enchantment, quality); a rejected promise when the call throws. */
export async function powerOf(tier: number, enchantment: number, quality: number): Promise<number> {
  const { itemPower } = await powerModule();
  return itemPower(tier, enchantment, quality);
}

/** Text of the module's source file. */
export const powerSource = (): string => readRepoFile(ITEM_POWER_MODULE);

/** Lines of the module's source that are import statements or re-exports from another module. */
export const powerImports = (): string[] =>
  powerSource()
    .split('\n')
    .filter((l) => /^\s*import\b/.test(l) || /\bfrom\s+['"]/.test(l));
