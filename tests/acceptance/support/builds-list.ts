// The Armory home (/<lang>/builds) and the saved-builds storage helper. Actions and reads only.
import { getPage, hrefOf, textOf } from './layout.ts';
import type { Visitor } from './browser.ts';

export const SAVED_KEY = 'ac.savedBuilds';

/** The server-rendered "New build" button of /<lang>/builds: its text and link. */
export async function newBuildButton(lang: string): Promise<{ status: number; text: string | null; href: string | null }> {
  const page = await getPage(`/${lang}/builds`);
  return { status: page.status, text: textOf(page, 'builds-new'), href: hrefOf(page, 'builds-new') };
}

type Store = Record<string, string>;

/** Installs an in-memory localStorage (bun has none) and returns the storage helper module loaded fresh. */
export function useFakeStorage(initial: Store = {}) {
  const data: Store = { ...initial };
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => void (data[k] = String(v)),
    removeItem: (k: string) => void delete data[k],
    clear: () => Object.keys(data).forEach((k) => delete data[k]),
    key: (i: number) => Object.keys(data)[i] ?? null,
    get length() {
      return Object.keys(data).length;
    },
  } as Storage;
  return { raw: () => data[SAVED_KEY] };
}

export async function savedBuildsModule() {
  return import('../../../src/lib/savedBuilds.ts');
}

/** The browser opens the builds list with this localStorage content (null = empty). */
export async function openBuildsWithStorage(v: Visitor, lang: string, saved: string | null) {
  await v.open(`/${lang}/builds`);
  if (saved !== null) {
    await v.setStorage(SAVED_KEY, saved);
    await v.reload();
  }
}

export async function savedItems(v: Visitor) {
  return v.allOf('builds-saved-item', true);
}
export async function savedItemsNow(v: Visitor) {
  return v.allOf('builds-saved-item');
}
export const emptyStateShown = (v: Visitor) => v.isShown('builds-saved-empty');
