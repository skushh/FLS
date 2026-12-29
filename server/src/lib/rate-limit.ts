/**
 * Small in-memory fixed-window limiter (per server instance). Complements the
 * per-account lockout by slowing password guessing across many usernames from
 * one address. If the API is scaled to several instances, move this to a
 * shared store.
 */
export function createLimiter(max: number, windowMs: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return {
    /** Returns true if the action is allowed, and counts it. */
    take(key: string): boolean {
      const now = Date.now();
      const h = hits.get(key);
      if (!h || h.resetAt <= now) {
        hits.set(key, { count: 1, resetAt: now + windowMs });
        if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
        return true;
      }
      h.count += 1;
      return h.count <= max;
    },
  };
}
