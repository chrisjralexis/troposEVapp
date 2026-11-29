// Fixed-window in-memory rate limiter. Adequate for a single instance
// (dev/beta). Replace with a shared store (Redis / edge) before scaling out.
export function createRateLimiter(limitPerMin: number) {
  const hits = new Map<string, { n: number; reset: number }>();
  return (key: string, now = Date.now()): { ok: boolean; remaining: number; reset: number } => {
    let h = hits.get(key);
    if (!h || h.reset <= now) { h = { n: 0, reset: now + 60_000 }; hits.set(key, h); }
    h.n++;
    if (hits.size > 50_000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
    return { ok: h.n <= limitPerMin, remaining: Math.max(0, limitPerMin - h.n), reset: h.reset };
  };
}
