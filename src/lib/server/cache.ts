/** Process-local TTL cache; the oldest entries are evicted beyond `maxEntries`. A ttl of 0 stores nothing. */
export function ttlCache<V>(ttlMs: number, maxEntries: number) {
  const map = new Map<string, { value: V; expires: number }>();
  return {
    get(key: string): V | undefined {
      const hit = map.get(key);
      if (!hit) return undefined;
      if (hit.expires <= Date.now()) {
        map.delete(key);
        return undefined;
      }
      return hit.value;
    },
    set(key: string, value: V): void {
      if (ttlMs <= 0 || maxEntries <= 0) return;
      map.delete(key);
      map.set(key, { value, expires: Date.now() + ttlMs });
      while (map.size > maxEntries) map.delete(map.keys().next().value as string);
    },
  };
}
