// Text helpers shared by the importer and item search. Never import lib/server here.

/** Search form of a name: NFD-decomposed, combining marks (accents) removed, lowercased. */
export function normalizeSearch(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}
