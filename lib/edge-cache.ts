import { API_BASE_URL } from "@/lib/config";
import { memoryCache } from "./memory-cache.ts";

/**
 * The Worker's edge cache (Cloudflare Cache API) that lib/api.ts and
 * app/api/backend keep public catalog reads in; absent under `next dev`.
 *
 * The rule that keeps it from ever hiding something a visitor asked for:
 *  - whoever triggers a catalog change (orders a title, checks for new
 *    episodes, asks for more of an actor's films, removes a title) gets the
 *    fresh-catalog cookie (lib/fresh-catalog.ts) and reads past the cache
 *    until it runs out — and their fresh copies are written back, so
 *    everyone else gets the new data on their next view;
 *  - "nothing there" (null, [], 0) is never cached: a title that is being
 *    re-added (the episodes check deletes and re-adds the series) must not
 *    be remembered as missing;
 *  - an admin removal also drops the title's cached details here.
 *
 * Cache API entries live per Cloudflare data centre, so a purge reaches the
 * one serving this request (for Bulgarian visitors almost always the same);
 * elsewhere the copy runs out by its TTL (minutes).
 *
 * On the Oracle VM (Node server) there is no Cache API; the process-wide
 * memory cache (lib/memory-cache.ts) takes its place with the same rules.
 */
export function edgeCache(): Pick<Cache, "match" | "put" | "delete"> | null {
  const storage = (globalThis as { caches?: CacheStorage & { default?: Cache } }).caches;
  return storage?.default ?? memoryCache();
}

/** Whether a response body is worth caching: not empty, not "nothing found". */
export function isCacheableBody(data: unknown): boolean {
  if (data === null || data === undefined || data === 0 || data === "") return false;
  if (Array.isArray(data)) return data.length > 0;
  const value = (data as { value?: unknown }).value;
  return !(Array.isArray(value) && value.length === 0);
}

/** The languages a details page is cached under (no ?lang = English). */
const CACHED_LANGS = ["", "bg"];

/** Drops one title's cached details (every language) in this data centre. */
export async function purgeTitleDetails(type: "movie" | "series", tmdbId: string) {
  const cache = edgeCache();
  if (!cache) return;
  const [path, key] = type === "movie" ? ["get-movie-details", "movieId"] : ["get-series-details", "id"];
  await Promise.all(
    CACHED_LANGS.map((lang) => {
      const query = new URLSearchParams({ [key]: tmdbId, ...(lang ? { lang } : {}) });
      return cache.delete(`${API_BASE_URL}/${path}?${query}`).catch(() => false);
    })
  );
}
