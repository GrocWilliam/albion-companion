// Labels of build stats and themes: static maps onto Paraglide messages (kept out of lib/server).
import { m } from '$lib/paraglide/messages';

type Locale = 'en' | 'fr';
type Msg = (inputs: Record<string, never>, options: { locale: Locale }) => string;

const STATS: Record<string, Msg> = {
  hitpointsmax: m.builds_stat_hitpointsmax,
  hitpointsregenerationbonus: m.builds_stat_hitpointsregenerationbonus,
  energymax: m.builds_stat_energymax,
  energyregenerationbonus: m.builds_stat_energyregenerationbonus,
  crowdcontrolresistance: m.builds_stat_crowdcontrolresistance,
  physicalarmor: m.builds_stat_physicalarmor,
  magicresistance: m.builds_stat_magicresistance,
  bonusdefensevsplayers: m.builds_stat_bonusdefensevsplayers,
  bonusdefensevsmobs: m.builds_stat_bonusdefensevsmobs,
  physicalattackdamagebonus: m.builds_stat_physicalattackdamagebonus,
  magicattackdamagebonus: m.builds_stat_magicattackdamagebonus,
  physicalspelldamagebonus: m.builds_stat_physicalspelldamagebonus,
  magicspelldamagebonus: m.builds_stat_magicspelldamagebonus,
  healbonus: m.builds_stat_healbonus,
  bonusccdurationvsplayers: m.builds_stat_bonusccdurationvsplayers,
  bonusccdurationvsmobs: m.builds_stat_bonusccdurationvsmobs,
  magiccooldownreduction: m.builds_stat_magiccooldownreduction,
  magiccasttimereduction: m.builds_stat_magiccasttimereduction,
  energycostreduction: m.builds_stat_energycostreduction,
  threatbonus: m.builds_stat_threatbonus,
  attackspeedbonus: m.builds_stat_attackspeedbonus,
  attackdamage: m.builds_stat_attackdamage,
  movespeedbonus: m.builds_stat_movespeedbonus,
  mountedmovespeed: m.builds_stat_mountedmovespeed,
  mountedhitpointsmax: m.builds_stat_mountedhitpointsmax,
  itempower: m.builds_stat_itempower,
  weight: m.builds_stat_weight,
};

const THEME_LABELS: Record<string, Msg> = {
  offence: m.builds_theme_offence,
  defence: m.builds_theme_defence,
  utility: m.builds_theme_utility,
  movement: m.builds_theme_movement,
  other: m.builds_theme_other,
};

/** The label of a STAT_FIELDS key; an unknown key returns itself. */
export function statLabel(key: string, locale: Locale): string {
  return Object.hasOwn(STATS, key) ? STATS[key]({}, { locale }) : key;
}

/** The label of a theme; an unknown theme returns itself. */
export function themeLabel(theme: string, locale: Locale): string {
  return Object.hasOwn(THEME_LABELS, theme) ? THEME_LABELS[theme]({}, { locale }) : theme;
}
