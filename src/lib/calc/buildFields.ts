/** Build fields: the slots of a build, the themes grouping its stats and the dump attributes summed over it (docs/dumps.md). Pure data, no imports. */
export const SLOTS = [
  'mainhand',
  'offhand',
  'head',
  'armor',
  'shoes',
  'cape',
  'bag',
  'mount',
  'food',
  'potion',
] as const;
export type Slot = (typeof SLOTS)[number];

export const GEAR_SLOTS = ['mainhand', 'offhand', 'head', 'armor', 'shoes', 'cape'] as const;

export const THEMES = ['offence', 'defence', 'utility', 'movement', 'other'] as const;
export type Theme = (typeof THEMES)[number];

/** Dump attribute (without the `@`) → its theme and whether a lower value is better. */
export const STAT_FIELDS: Record<string, { theme: Theme; lowerIsBetter: boolean }> = {
  hitpointsmax: { theme: 'defence', lowerIsBetter: false },
  hitpointsregenerationbonus: { theme: 'defence', lowerIsBetter: false },
  energymax: { theme: 'utility', lowerIsBetter: false },
  energyregenerationbonus: { theme: 'utility', lowerIsBetter: false },
  crowdcontrolresistance: { theme: 'defence', lowerIsBetter: false },
  physicalarmor: { theme: 'defence', lowerIsBetter: false },
  magicresistance: { theme: 'defence', lowerIsBetter: false },
  bonusdefensevsplayers: { theme: 'defence', lowerIsBetter: false },
  bonusdefensevsmobs: { theme: 'defence', lowerIsBetter: false },
  physicalattackdamagebonus: { theme: 'offence', lowerIsBetter: false },
  magicattackdamagebonus: { theme: 'offence', lowerIsBetter: false },
  physicalspelldamagebonus: { theme: 'offence', lowerIsBetter: false },
  magicspelldamagebonus: { theme: 'offence', lowerIsBetter: false },
  healbonus: { theme: 'offence', lowerIsBetter: false },
  bonusccdurationvsplayers: { theme: 'utility', lowerIsBetter: false },
  bonusccdurationvsmobs: { theme: 'utility', lowerIsBetter: false },
  magiccooldownreduction: { theme: 'utility', lowerIsBetter: false },
  magiccasttimereduction: { theme: 'utility', lowerIsBetter: false },
  energycostreduction: { theme: 'utility', lowerIsBetter: false },
  threatbonus: { theme: 'utility', lowerIsBetter: false },
  attackspeedbonus: { theme: 'offence', lowerIsBetter: false },
  attackdamage: { theme: 'offence', lowerIsBetter: false },
  movespeedbonus: { theme: 'movement', lowerIsBetter: false },
  mountedmovespeed: { theme: 'movement', lowerIsBetter: false },
  mountedhitpointsmax: { theme: 'defence', lowerIsBetter: false },
  itempower: { theme: 'other', lowerIsBetter: false },
  weight: { theme: 'other', lowerIsBetter: true },
};
