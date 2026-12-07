/**
 * Which Cloudflare cache tags an edge-cached gateway read carries (see
 * lib/edge-cache.ts). lumo-movies-svc / lumo-series-svc's database triggers
 * (internal/cachepurge) name the same tags when a row changes, and
 * app/api/internal/purge-cache purges them — so the two lists must match:
 *
 *   m:<tmdb> / s:<tmdb>   one movie's / series' details and facts
 *   movies / series       listings, search, trending, counts, title names
 *   movies-all / ...      every entry of that kind (the overflow purge)
 *   a:<imdb>              one actor's page and filmography (a:nm0000138)
 *   actors                actor suggestions
 *   actors-all            every actor read (the overflow purge)
 *   html                  every cached whole page (lib/html-cache.ts; purged on each server start)
 *
 * No imports: the node test runner loads it as it is.
 */

const MOVIE_LISTS = new Set([
  "get-trending-movies",
  "discover-movies",
  "discover-movies-count",
  "get-movies-by-title",
  "get-searched-movies-count",
  "get-movie-titles",
  "get-movie-years",
]);
const SERIES_LISTS = new Set([
  "get-trending-series",
  "discover-series",
  "discover-series-count",
  "get-series-by-title",
  "get-searched-series-count",
  "get-series-titles",
  "get-series-years",
]);

/** Tags for one gateway path (no leading slash needed) and its query. */
export function cacheTags(path: string, params: URLSearchParams | Record<string, string | undefined> = {}): string[] {
  const get = (key: string) => (params instanceof URLSearchParams ? params.get(key) : params[key]) ?? "";
  const clean = path.replace(/^\/+/, "");
  const [head] = clean.split("/");
  const id = (value: string) => (/^\d+$/.test(value) ? value : "");

  if (head === "get-movie-details" || head === "get-movie-facts") {
    const tmdb = id(get(head === "get-movie-details" ? "movieId" : "tmdbId"));
    return tmdb ? [`m:${tmdb}`, "movies-all"] : ["movies", "movies-all"];
  }
  if (head === "get-series-details" || head === "get-series-facts") {
    const tmdb = id(get(head === "get-series-details" ? "id" : "tmdbId"));
    return tmdb ? [`s:${tmdb}`, "series-all"] : ["series", "series-all"];
  }
  if (MOVIE_LISTS.has(head) || head === "search-movies-matching-results") return ["movies", "movies-all"];
  if (SERIES_LISTS.has(head) || head === "search-series-matching-results") return ["series", "series-all"];
  if (head === "actor") {
    // /actor/nm… and /actor/latest-works/nm…: only that actor's changes purge it
    // (a translation backfill touching other actors no longer does).
    const imdb = clean.split("/").find((part) => /^nm\d{1,12}$/.test(part));
    return imdb ? [`a:${imdb}`, "actors-all"] : ["actors", "actors-all"];
  }
  if (head === "actors" || head === "suggest-movie-actors" || head === "suggest-series-actors") return ["actors", "actors-all"];
  // Anything else cached later: purged with either catalog.
  return ["movies-all", "series-all"];
}

/** The Cache-Tag header value (comma separated). */
export const cacheTagHeader = (tags: string[]) => tags.join(",");

/** A tag the purge endpoint accepts: what cacheTags() makes, nothing else. */
export const isValidTag = (tag: unknown): tag is string =>
  typeof tag === "string" && /^(?:[ms]:\d{1,12}|a:nm\d{1,12}|movies|series|movies-all|series-all|actors|actors-all|html)$/.test(tag);
