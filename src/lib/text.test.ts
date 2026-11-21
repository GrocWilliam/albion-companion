import { describe, expect, test } from 'bun:test';
import { normalizeSearch } from './text';

describe('normalizeSearch', () => {
  test('strips accents and lowercases', () => {
    expect(normalizeSearch('Épée Large')).toBe('epee large');
    expect(normalizeSearch('Barre de titane forgé')).toBe('barre de titane forge');
  });

  test('keeps apostrophes and other punctuation', () => {
    expect(normalizeSearch("Sac de l'Adepte")).toBe("sac de l'adepte");
    expect(normalizeSearch("Expert's Broadsword")).toBe("expert's broadsword");
  });

  test('handles precomposed and decomposed input alike, and the empty string', () => {
    expect(normalizeSearch('Ç̧a')).toBe('ca');
    expect(normalizeSearch('é')).toBe('e');
    expect(normalizeSearch('')).toBe('');
  });
});
