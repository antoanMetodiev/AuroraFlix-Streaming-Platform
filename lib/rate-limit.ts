/**
 * Per-IP rate limits for /api/*, checked in worker.ts before Next renders
 * anything (a blocked request costs almost no Worker CPU).
 *
 * Counters are Cloudflare's Workers Rate Limiting bindings (wrangler.jsonc
 * "ratelimits"): local to each Cloudflare location, no network call, free.
 * They are approximate by design: protection against bots and spam, not
 * exact quotas. A missing binding (next dev, tests) or a failing one lets
 * the request through: the limiter must never stand between a visitor and
 * the site.
 *
 * Only the website goes through here; the mobile app calls the gateway at
 * origin.auroraflix.cloud directly.
 *
 * On the Oracle VM (Node server) there are no bindings: deploy/oracle/front.mjs
 * passes memory limiters (createMemoryLimiter) with the same limits instead.
 */

/** The binding shape (Cloudflare's RateLimit). */
export type RateLimiter = { limit(options: { key: string }): Promise<{ success: boolean }> };

export type RateLimitRule = {
  /** Binding name in wrangler.jsonc; its limit/period live there. */
  binding: "RL_EXPENSIVE" | "RL_WRITE" | "RL_READ";
  /** Seconds, the binding's period: what Retry-After says. */
  period: 10 | 60;
  /** Requests per period and IP (the binding's "simple.limit"). */
  limit: number;
};

/** Keep in step with wrangler.jsonc "ratelimits" (a test checks it). */
export const RULES = {
  /** Things that start real work elsewhere: generators, TMDB, Gemini, e-mail, subtitle requests. */
  expensive: { binding: "RL_EXPENSIVE", period: 60, limit: 10 },
  /** Every other change: comments, likes, playlists, friends, watch progress. */
  write: { binding: "RL_WRITE", period: 60, limit: 60 },
  /** Reads: generous, only stops scraping and loops. */
  read: { binding: "RL_READ", period: 10, limit: 150 },
} as const satisfies Record<string, RateLimitRule>;

const EXPENSIVE_POSTS = [
  /^\/api\/backend\/(search-movies|search-series|check-for-new-episodes)\/?$/,
  /^\/api\/backend\/add-movies-by-actor\//,
  /^\/api\/subtitles\/request\/?$/,
  /^\/api\/assistant\/?$/,
  /^\/api\/contact\/?$/,
];

/** Which limit applies to this request, or null for none. */
export function ruleFor(method: string, pathname: string): RateLimitRule | null {
  if (!pathname.startsWith("/api/")) return null;
  // Our own Go services (cache purge) call these with a shared secret.
  if (pathname.startsWith("/api/internal/")) return null;
  const verb = method.toUpperCase();
  if (verb === "OPTIONS") return null;
  if (verb === "GET" || verb === "HEAD") return RULES.read;
  if (verb === "POST" && EXPENSIVE_POSTS.some((pattern) => pattern.test(pathname))) return RULES.expensive;
  return RULES.write;
}

export const RATE_LIMITED_HEADER = "X-Rate-Limited";

/** The body every limited request gets; the site's UI keys its message on `error`. */
export function rateLimitedResponse(rule: RateLimitRule): Response {
  return new Response(JSON.stringify({ error: "rate_limited", retryAfter: rule.period }), {
    status: 429,
    headers: {
      "Content-Type": "application/json",
      "Retry-After": String(rule.period),
      // Tells the browser (lib/rate-limit-notice.ts) it's this limiter, not some other 429.
      [RATE_LIMITED_HEADER]: "1",
      "Cache-Control": "no-store",
    },
  });
}

/**
 * A 429 response when this request is over its limit, else null (go on).
 * Keyed by the visitor's IP (CF-Connecting-IP, set by Cloudflare) and the rule,
 * so heavy reading never uses up someone's comments.
 */
export async function checkRateLimit(request: Request, env: unknown): Promise<Response | null> {
  try {
    const rule = ruleFor(request.method, new URL(request.url).pathname);
    if (!rule) return null;
    const ip = request.headers.get("cf-connecting-ip");
    if (!ip) return null;
    const limiter = (env as Record<string, RateLimiter | undefined> | undefined)?.[rule.binding];
    if (!limiter || typeof limiter.limit !== "function") return null;
    const { success } = await limiter.limit({ key: `${rule.binding}:${ip}` });
    return success ? null : rateLimitedResponse(rule);
  } catch {
    return null;
  }
}

/**
 * A RateLimiter kept in memory, for the Node server: at most rule.limit calls
 * per key in each rule.period window (fixed windows, like Cloudflare's simple
 * limiter). Old windows are dropped as keys come back, plus a sweep now and then.
 */
export function createMemoryLimiter(rule: Pick<RateLimitRule, "limit" | "period">, now: () => number = Date.now): RateLimiter & { size(): number } {
  const windows = new Map<string, { start: number; count: number }>();
  const periodMs = rule.period * 1000;
  let lastSweep = now();
  return {
    async limit({ key }) {
      const t = now();
      if (t - lastSweep > 5 * periodMs) {
        for (const [k, w] of windows) if (t - w.start >= periodMs) windows.delete(k);
        lastSweep = t;
      }
      let w = windows.get(key);
      if (!w || t - w.start >= periodMs) {
        w = { start: t, count: 0 };
        windows.set(key, w);
      }
      w.count += 1;
      return { success: w.count <= rule.limit };
    },
    size: () => windows.size,
  };
}

/** The env object checkRateLimit reads, with memory limiters for every rule. */
export function memoryLimiterEnv(now: () => number = Date.now): Record<RateLimitRule["binding"], RateLimiter> {
  return {
    RL_EXPENSIVE: createMemoryLimiter(RULES.expensive, now),
    RL_WRITE: createMemoryLimiter(RULES.write, now),
    RL_READ: createMemoryLimiter(RULES.read, now),
  };
}
