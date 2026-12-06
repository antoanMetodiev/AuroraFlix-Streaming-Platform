import type { Movie } from "@/types/movie";
import type { Series } from "@/types/series";
import type { Actor, ActorLatestWork } from "@/types/actor";
import type { RecordFacts } from "@/types/facts";
import { API_BASE_URL } from "@/lib/config";
import { gatewayFetch } from "@/lib/gateway-fetch";
import { recordServed } from "@/lib/served-by";
import { cookies } from "next/headers";
import { FRESH_CATALOG_COOKIE } from "@/lib/fresh-catalog";
import { getRequestLocale } from "@/lib/i18n/request-locale";
import { edgeCache, isCacheableBody } from "@/lib/edge-cache";
import { cacheTagHeader, cacheTags } from "@/lib/cache-tags";

/**
 * Asks for the visitor's language (?lang=bg — see getRequestLocale):
 * the movies / series services then answer with that language's titles,
 * descriptions, posters and trailers where TMDB has them, and the English
 * title in `originalTitle`. English needs no parameter. Off for the sitemap,
 * which only needs ids and the (English, URL-building) titles.
 */
async function languageParam(localized: boolean): Promise<{ lang?: string }> {
  if (!localized) return {};
  try {
    const locale = await getRequestLocale();
    return locale === "en" ? {} : { lang: locale };
  } catch {
    // Outside a request (nothing to read the language from).
    return {};
  }
}

/**
 * How long (seconds) curated rows stay cached: trending (the generators
 * refresh it once a day) and the top-rated picks behind the homepage's
 * "Popular" and the details page's "Similar titles".
 */
export const CURATED_CACHE_TTL_S = 30 * 60;

/**
 * How long (seconds) the /movies and /series listings (and their counts)
 * stay cached. Whoever orders a title bypasses this (lib/fresh-catalog.ts),
 * so it's only how long other visitors may wait to see a new arrival on a
 * page nobody has refreshed.
 */
// An hour (5 min until 2026-12-05): the catalog triggers purge the lists at
// once when a title is added, removed or something on its card changes.
const LISTING_CACHE_TTL_S = 60 * 60;

/**
 * Details of one movie / series (with its episodes and cast) and the search
 * results. These change when a scraper attaches BG audio, a generator adds
 * episodes or a title is ordered; whoever triggered that reads past the cache
 * (lib/fresh-catalog.ts) and writes the fresh copy back, everyone else sees
 * it within this long. The most visited pages, so the biggest saving on the
 * Render gateway and the Aiven connection limits.
 */
// An hour (10 min until 2026-12-05): any change to the title purges m:/s:<id>.
const DETAIL_CACHE_TTL_S = 60 * 60;

/** Actor pages and their filmographies: purged per actor (a:<imdb>) when they change. */
const ACTOR_CACHE_TTL_S = 6 * 60 * 60;

/** The facts panel (budget, crew, social pages) — straight from TMDB, rarely changes. */
const FACTS_CACHE_TTL_S = 24 * 60 * 60;


/** Whether this visitor just ordered a title — see lib/fresh-catalog.ts. */
async function wantsFreshCatalog(): Promise<boolean> {
  try {
    return (await cookies()).has(FRESH_CATALOG_COOKIE);
  } catch {
    // Outside a request (nothing to read the cookie from).
    return false;
  }
}

/** An empty list is often a downstream hiccup, not real data — never worth caching. */
async function getJson<T>(
  path: string,
  params?: Record<string, string | number | undefined>,
  { localized = true, cacheTtl }: { localized?: boolean; cacheTtl?: number } = {}
): Promise<T | null> {
  try {
    params = { ...params, ...(await languageParam(localized)) };
    const query = params
      ? "?" +
        new URLSearchParams(
          Object.entries(params).filter((entry): entry is [string, string | number] => entry[1] !== undefined)
            .map(([key, value]) => [key, String(value)])
        ).toString()
      : "";

    const url = `${API_BASE_URL}${path}${query}`;

    // The backend has no way to tell us when a title is added/updated (no
    // webhooks, no cache-invalidation hooks), so by default every call hits the
    // origin fresh. Calls that opt in with a cacheTtl (trending, popular,
    // listings, details, search, actors, facts) are kept in the Worker's
    // edge cache, keyed by the full URL (so per language and per filter), and
    // stale data there lasts at most that long. Also spares visitors a wait on
    // the Render gateway's cold start for most homepage / listing views.
    // Someone who just ordered a title reads past the cache (and refreshes it
    // with what they get) — see lib/fresh-catalog.ts.
    const cache = cacheTtl ? edgeCache() : null;
    if (cache && !(await wantsFreshCatalog())) {
      const hit = await cache.match(url).catch(() => undefined);
      if (hit) {
        recordServed("cache", url);
        return (await hit.json()) as T;
      }
    }

    const response = await gatewayFetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });

    if (!response.ok) return null;
    const data = (await response.json()) as T;

    if (cache && isCacheableBody(data)) {
      // A fresh Response, so none of the origin's own headers (no-store,
      // Set-Cookie) can keep it out of the cache.
      await cache
        .put(
          url,
          new Response(JSON.stringify(data), {
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": `public, max-age=${cacheTtl}`,
              // Purged by the catalog services when this data changes (lib/cache-tags.ts).
              "Cache-Tag": cacheTagHeader(cacheTags(path, Object.fromEntries(Object.entries(params ?? {}).map(([k, v]) => [k, v === undefined ? undefined : String(v)])))),
            },
          })
        )
        .catch(() => {});
    }
    return data;
  } catch {
    return null;
  }
}

function unwrapList<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === "object" && Array.isArray((data as { value?: unknown }).value)) {
    return (data as { value: T[] }).value;
  }
  return [];
}

/**
 * The gateway sometimes wraps collections as `{ value: T[], Count: number }`
 * (OData-style) and sometimes returns a bare array, so both shapes are handled.
 */
export async function getTrendingMovies(): Promise<Movie[]> {
  const data = await getJson<unknown>("/get-trending-movies", undefined, { cacheTtl: CURATED_CACHE_TTL_S });
  return unwrapList<Movie>(data);
}

/**
 * Series counterpart of getTrendingMovies, backed by lumo-series-svc's own
 * trending_series table (added alongside this — the shape matches
 * TrendingMovie field for field, including the hero-only trailerVideoURL /
 * logoURL). Returns the slim trending rows, not full catalog Series: no
 * castList/allEpisodes/imagesList, which the homepage hero doesn't read.
 */
export async function getTrendingSeries(): Promise<Series[]> {
  const data = await getJson<unknown>("/get-trending-series", undefined, { cacheTtl: CURATED_CACHE_TTL_S });
  return unwrapList<Series>(data);
}

const PAGE_SIZE = 30;

export type SortOption = "newest" | "oldest" | "top_rated";

export type DiscoverFilters = {
  genre?: string;
  year?: string;
  actor?: string;
  /**
   * Search by description (2026-12-06): movies-svc / series-svc rank the
   * titles by meaning (internal/semantic, embeddings on the Oracle VM); the
   * other filters then apply to the closest ones, best match first.
   */
  about?: string;
  /** Series only: exact TMDB network name (the movies service ignores it). */
  network?: string;
  sort?: SortOption;
  /** Only titles with a Bulgarian dub (series: at least one dubbed episode). */
  bgAudio?: boolean;
};

/** Same as the services' semantic.CleanQuery: one space between words, 200 chars at most. */
export function cleanAbout(about?: string): string | undefined {
  const clean = about?.split(/\s+/).filter(Boolean).join(" ").slice(0, 200);
  return clean || undefined;
}

function discoverParams(filters: DiscoverFilters, page: number) {
  return {
    genre: filters.genre,
    year: filters.year,
    actorName: filters.actor,
    about: cleanAbout(filters.about),
    network: filters.network,
    sort: filters.sort,
    audio: filters.bgAudio ? "bg" : undefined,
    page: page - 1,
    size: PAGE_SIZE,
  };
}

/** `cacheTtl` defaults to the listing one; curated sections pass CURATED_CACHE_TTL_S. */
export async function getMoviesDiscover(filters: DiscoverFilters, page: number, cacheTtl = LISTING_CACHE_TTL_S): Promise<Movie[]> {
  const data = await getJson<unknown>("/discover-movies", discoverParams(filters, page), { cacheTtl });
  return unwrapList<Movie>(data);
}

export async function getSeriesDiscover(filters: DiscoverFilters, page: number, cacheTtl = LISTING_CACHE_TTL_S): Promise<Series[]> {
  const data = await getJson<unknown>("/discover-series", discoverParams(filters, page), { cacheTtl });
  return unwrapList<Series>(data);
}

/**
 * The whole catalog in one request each (slim rows: title/ids/date only) —
 * for app/sitemap.ts. The discover endpoints take any page size; 10,000 is
 * comfortably above the catalog (≈4,800 movies, ≈700 series as of
 * 2026-10-14) while still well under the 50,000-URL limit of one sitemap.
 */
const SITEMAP_PAGE_SIZE = 10_000;

export async function getAllMovies(): Promise<Movie[]> {
  const data = await getJson<unknown>("/discover-movies", { page: 0, size: SITEMAP_PAGE_SIZE }, { localized: false });
  return unwrapList<Movie>(data);
}

export async function getAllSeries(): Promise<Series[]> {
  const data = await getJson<unknown>("/discover-series", { page: 0, size: SITEMAP_PAGE_SIZE }, { localized: false });
  return unwrapList<Series>(data);
}

/**
 * The release years that have at least one movie / series, newest first —
 * the year filter lists only these (no empty years). [] when the call fails:
 * the filter then falls back to every year (lib/year-options.ts).
 */
export async function getMovieYears(): Promise<string[]> {
  return yearList(await getJson<unknown>("/get-movie-years", {}, { localized: false, cacheTtl: LISTING_CACHE_TTL_S }));
}

export async function getSeriesYears(): Promise<string[]> {
  return yearList(await getJson<unknown>("/get-series-years", {}, { localized: false, cacheTtl: LISTING_CACHE_TTL_S }));
}

function yearList(data: unknown): string[] {
  return Array.isArray(data) ? data.filter((y): y is string => typeof y === "string" && /^\d{4}$/.test(y)) : [];
}

export async function getMoviesDiscoverCount(filters: DiscoverFilters): Promise<number> {
  return getCount("/discover-movies-count", { genre: filters.genre, year: filters.year, actorName: filters.actor, about: cleanAbout(filters.about), audio: filters.bgAudio ? "bg" : undefined }, LISTING_CACHE_TTL_S);
}

export async function getSeriesDiscoverCount(filters: DiscoverFilters): Promise<number> {
  return getCount("/discover-series-count", { genre: filters.genre, year: filters.year, actorName: filters.actor, network: filters.network, about: cleanAbout(filters.about), audio: filters.bgAudio ? "bg" : undefined }, LISTING_CACHE_TTL_S);
}

export async function searchMovies(title: string): Promise<Movie[]> {
  const data = await getJson<unknown>("/get-movies-by-title", { title }, { cacheTtl: LISTING_CACHE_TTL_S });
  return unwrapList<Movie>(data);
}

export async function searchSeries(title: string): Promise<Series[]> {
  const data = await getJson<unknown>("/get-series-by-title", { title }, { cacheTtl: LISTING_CACHE_TTL_S });
  return unwrapList<Series>(data);
}

async function getCount(
  path: string,
  params?: Record<string, string | number | undefined>,
  cacheTtl?: number
): Promise<number> {
  const data = await getJson<number>(path, params, { cacheTtl });
  return typeof data === "number" ? data : 0;
}

export const getSearchedMoviesCount = (title: string) => getCount("/get-searched-movies-count", { title }, LISTING_CACHE_TTL_S);
export const getSearchedSeriesCount = (title: string) => getCount("/get-searched-series-count", { title }, LISTING_CACHE_TTL_S);

export async function getMovieDetails(movieId: string): Promise<Movie | null> {
  if (!movieId) return null;
  return getJson<Movie>("/get-movie-details", { movieId }, { cacheTtl: DETAIL_CACHE_TTL_S });
}

export async function getSeriesDetails(id: string): Promise<Series | null> {
  if (!id) return null;
  return getJson<Series>("/get-series-details", { id }, { cacheTtl: DETAIL_CACHE_TTL_S });
}

/** One actor by IMDb id ("nm…"), in the request's language; null when unknown or on failure. */
export async function getActor(imdbId: string): Promise<Actor | null> {
  if (!imdbId) return null;
  return getJson<Actor>(`/actor/${encodeURIComponent(imdbId)}`, undefined, { cacheTtl: ACTOR_CACHE_TTL_S });
}

export async function getActorLatestWorks(imdbId: string): Promise<ActorLatestWork[]> {
  const data = await getJson<unknown>(`/actor/latest-works/${encodeURIComponent(imdbId)}`, undefined, { cacheTtl: ACTOR_CACHE_TTL_S });
  return unwrapList<ActorLatestWork>(data);
}

/** A movie's / series' facts panel (original title and language, budget, crew, social pages). */
export async function getRecordFacts(type: "movie" | "series", tmdbId: string | null | undefined): Promise<RecordFacts | null> {
  if (!tmdbId) return null;
  return getJson<RecordFacts>(type === "movie" ? "/get-movie-facts" : "/get-series-facts", { tmdbId }, { localized: false, cacheTtl: FACTS_CACHE_TTL_S });
}
