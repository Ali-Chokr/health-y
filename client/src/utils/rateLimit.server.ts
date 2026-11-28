/**
 * Small in-memory rate limiter (per server process). Good enough for one instance;
 * with several instances, move the counters to the database or Redis.
 */
type Bucket = { count: number; resetAt: number }

const buckets = new Map<string, Bucket>()
let lastSweep = 0

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): { ok: boolean; retryAfterMs: number } {
  if (now - lastSweep > 60_000) {
    for (const [k, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(k)
    lastSweep = now
  }

  const bucket = buckets.get(key)
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs })
    return { ok: true, retryAfterMs: 0 }
  }
  if (bucket.count >= limit) return { ok: false, retryAfterMs: bucket.resetAt - now }
  bucket.count += 1
  return { ok: true, retryAfterMs: 0 }
}

/**
 * Identifies the visitor for rate limiting. Behind a proxy, configure it to set
 * X-Forwarded-For (and not trust the client's own value).
 */
export function clientKey(request: Request): string {
  const forwarded = request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim()
  return forwarded || request.headers.get('X-Real-IP') || 'unknown'
}

export function resetRateLimits() {
  buckets.clear()
}
