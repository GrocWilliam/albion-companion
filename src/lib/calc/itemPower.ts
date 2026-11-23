// Item power = 300 + 100 × tier + 100 × enchantment + quality bonus. The one numeric game formula allowed in lib/calc
// (see docs/game-constants.md, "Item power"). Pure: no imports, no db, no network, no clock.

// Quality 1 (normal) to 5 (masterpiece); index = quality - 1.
const QUALITY_BONUS = [0, 20, 40, 60, 100] as const;

function requireInteger(name: string, value: number, min: number, max: number): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be an integer from ${min} to ${max}, got ${value}`);
  }
}

/** Item power of an item of `tier` (1–8), `enchantment` (0–4) and `quality` (1–5). Throws a RangeError otherwise. */
export function itemPower(tier: number, enchantment: number, quality: number): number {
  requireInteger('tier', tier, 1, 8);
  requireInteger('enchantment', enchantment, 0, 4);
  requireInteger('quality', quality, 1, 5);
  return 300 + 100 * tier + 100 * enchantment + QUALITY_BONUS[quality - 1];
}
