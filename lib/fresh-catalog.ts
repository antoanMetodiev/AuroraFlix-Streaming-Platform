/**
 * Set in the browser right after this visitor changes the catalog: orders a
 * title, checks a series for new episodes, asks for more of an actor's films
 * (and on an admin removal). While it lives, lib/api.ts and app/api/backend
 * skip the edge cache for them, so what they asked for shows up the moment
 * the generator has added it — never a cache TTL later. Their fresh
 * responses are written back to the cache too, so everyone else gets it on
 * their next view. See lib/edge-cache.ts.
 *
 * 30 minutes: a generator on a sleeping Render service can take a few
 * minutes (cold start + the TMDB fetch chain); this covers that with room.
 */
export const FRESH_CATALOG_COOKIE = "aurora_fresh_catalog";
const FRESH_CATALOG_MAX_AGE_S = 30 * 60;

export function markCatalogFresh() {
  document.cookie = `${FRESH_CATALOG_COOKIE}=1; max-age=${FRESH_CATALOG_MAX_AGE_S}; path=/; samesite=lax`;
}
