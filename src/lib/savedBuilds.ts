// Saved builds of this browser (slug + name, newest first). Never imports lib/server.
export const SAVED_BUILDS_KEY = 'ac.savedBuilds';
export const SAVED_BUILDS_MAX = 20;

export type SavedBuild = { slug: string; name: string };

export function getSavedBuilds(): SavedBuild[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SAVED_BUILDS_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is SavedBuild =>
          typeof x === 'object' && x !== null && typeof x.slug === 'string' && typeof x.name === 'string',
      )
      .map((x) => ({ slug: x.slug, name: x.name }))
      .slice(0, SAVED_BUILDS_MAX);
  } catch {
    return [];
  }
}

export function addSavedBuild(build: SavedBuild): void {
  try {
    const next = [
      { slug: build.slug, name: build.name },
      ...getSavedBuilds().filter((b) => b.slug !== build.slug),
    ].slice(0, SAVED_BUILDS_MAX);
    localStorage.setItem(SAVED_BUILDS_KEY, JSON.stringify(next));
  } catch {
    // storage unavailable: saved builds are best effort
  }
}
