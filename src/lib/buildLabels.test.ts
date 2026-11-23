import { expect, test } from 'bun:test';
import en from '../../messages/en.json';
import fr from '../../messages/fr.json';
import { STAT_FIELDS, THEMES } from './calc/buildFields';
import { statLabel, themeLabel } from './buildLabels';

test('every stat and theme has a label in both catalogs', () => {
  for (const k of Object.keys(STAT_FIELDS)) {
    for (const cat of [en, fr] as Record<string, string>[]) expect(cat[`builds_stat_${k}`]).toBeTruthy();
    expect(statLabel(k, 'fr')).toBe((fr as Record<string, string>)[`builds_stat_${k}`]);
  }
  for (const t of THEMES) expect(themeLabel(t, 'en')).toBe((en as Record<string, string>)[`builds_theme_${t}`]);
});

test('an unknown key returns itself', () => {
  expect(statLabel('not_a_field', 'en')).toBe('not_a_field');
  expect(themeLabel('nope', 'fr')).toBe('nope');
});
