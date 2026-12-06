/**
 * The Node server's stand-in for the Worker's edge cache (Cloudflare Cache
 * API), used when the site runs on the Oracle VM (AURORA_MEMORY_CACHE=1, see
 * deploy/oracle). Same contract as lib/edge-cache.ts relies on:
 *   match(url) → a fresh Response or undefined, put(url, response), delete(url),
 * with the lifetime from the response's Cache-Control max-age and the tags
 * from its Cache-Tag header, so the catalog services' instant purge
 * (/api/internal/purge-cache → purgeTags) works here too.
 *
 * One Node process serves the whole site, so one cache in memory is the whole
 * cache. Bounded: past MAX_ENTRIES the least recently used entries go.
 */
type Entry = { body: string; status: number; headers: [string, string][]; expiresAt: number; tags: string[] };

export const MAX_ENTRIES = 20_000;

const keyOf = (request: RequestInfo | URL) =>
  typeof request === "string" ? request : request instanceof URL ? request.href : request.url;

function maxAgeSeconds(cacheControl: string | null): number {
  const match = /(?:^|,)\s*(?:s-)?max-age=(\d+)/i.exec(cacheControl ?? "");
  return match ? Number(match[1]) : 0;
}

export class MemoryCache {
  private entries = new Map<string, Entry>();
  private readonly now: () => number;
  private readonly maxEntries: number;

  constructor(now: () => number = Date.now, maxEntries = MAX_ENTRIES) {
    this.now = now;
    this.maxEntries = maxEntries;
  }

  async match(request: RequestInfo | URL): Promise<Response | undefined> {
    const key = keyOf(request);
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    // Most recently used goes to the end (Map keeps insertion order).
    this.entries.delete(key);
    this.entries.set(key, entry);
    return new Response(entry.body, { status: entry.status, headers: entry.headers });
  }

  async put(request: RequestInfo | URL, response: Response): Promise<void> {
    const ttl = maxAgeSeconds(response.headers.get("cache-control"));
    // Like the Cache API: nothing without a lifetime, nothing partial or failed.
    if (ttl <= 0 || response.status !== 200) return;
    const key = keyOf(request);
    const body = await response.text();
    const tags = (response.headers.get("cache-tag") ?? "")
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);
    this.entries.delete(key);
    this.entries.set(key, { body, status: response.status, headers: [...response.headers], expiresAt: this.now() + ttl * 1000, tags });
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  async delete(request: RequestInfo | URL): Promise<boolean> {
    return this.entries.delete(keyOf(request));
  }

  /** Drops every entry carrying any of these tags; returns how many went. */
  purgeTags(tags: string[]): number {
    const wanted = new Set(tags);
    let removed = 0;
    for (const [key, entry] of this.entries) {
      if (entry.tags.some((tag) => wanted.has(tag))) {
        this.entries.delete(key);
        removed++;
      }
    }
    return removed;
  }

  get size(): number {
    return this.entries.size;
  }
}

const GLOBAL_KEY = "__auroraMemoryCache";

/** The process-wide cache on the Node server; null anywhere else (Worker, tests, next dev). */
export function memoryCache(): MemoryCache | null {
  if (process.env.AURORA_MEMORY_CACHE !== "1") return null;
  const holder = globalThis as unknown as Record<string, MemoryCache | undefined>;
  return (holder[GLOBAL_KEY] ??= new MemoryCache());
}
