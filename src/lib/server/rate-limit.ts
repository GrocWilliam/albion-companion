// Process-local sliding-window rate limiter.
export function rateLimiter(limit: number, windowMs: number, now: () => number = Date.now) {
  const hits = new Map<string, number[]>();
  return {
    /** True while `key` has made at most `limit` hits in the last `windowMs`. */
    hit(key: string): boolean {
      const t = now();
      const recent = (hits.get(key) ?? []).filter((h) => h > t - windowMs);
      const allowed = recent.length < limit;
      if (allowed) recent.push(t);
      if (recent.length) hits.set(key, recent);
      else hits.delete(key);
      return allowed;
    },
  };
}

/** Shared by every watchlist write: 30 per 60 s per client. */
export const watchlistWriteLimiter = rateLimiter(30, 60_000);

/** POST /api/craft/evaluate: 30 per 60 s per client IP. */
export const craftEvaluateLimiter = rateLimiter(30, 60_000);

/** Build saves (POST /api/builds and the editor's save action): 30 per 60 s per client IP. */
export const buildWriteLimiter = rateLimiter(30, 60_000);
