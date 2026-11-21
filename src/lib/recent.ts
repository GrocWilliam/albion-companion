// Recently viewed items, kept in the browser. Never imports lib/server.
export const RECENT_KEY = 'ac.recentItems';
export const RECENT_MAX = 8;

export function getRecent(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function addRecent(id: string): void {
  try {
    const next = [id, ...getRecent().filter((x) => x !== id)].slice(0, RECENT_MAX);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // storage unavailable: recents are best effort
  }
}
