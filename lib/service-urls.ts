/**
 * Backend services my-app calls directly (not through the gateway): the
 * subtitle/BG-audio takers and the admin endpoints of movies/series/user-svc.
 * Each is Oracle first (Cloudflare Tunnel hostnames, oracle-migration.md) with
 * its Render copy as the backup, by the same rules as gatewayFetch.
 *
 * Since Phase 5 the Render copies read a read-only database, so admin writes
 * (remove title, actor translations, …) must reach Oracle: they only fall back
 * when Oracle could not be reached at all.
 *
 * An env var (MOVIES_SVC_URL, …) replaces the Oracle URL and turns the
 * backup off (local dev).
 */
import { gatewayFetch } from "./gateway-fetch.ts";

export type ServicePair = { primary: string; fallback: string };

function pair(envName: string, oracle: string, render: string): ServicePair {
  const fromEnv = process.env[envName];
  return fromEnv ? { primary: fromEnv, fallback: "" } : { primary: oracle, fallback: render };
}

export const SERVICES = {
  movies: pair("MOVIES_SVC_URL", "https://movies-origin.auroraflix.cloud", "https://lumo-movies-svc.onrender.com"),
  series: pair("SERIES_SVC_URL", "https://series-origin.auroraflix.cloud", "https://lumo-series-svc.onrender.com"),
  user: pair("USER_SVC_URL", "https://user-origin.auroraflix.cloud", "https://lumo-new-user-svc.onrender.com"),
  moviesTaker: pair(
    "SUBTITLES_TAKER_URL",
    "https://taker-movies-origin.auroraflix.cloud",
    "https://lumo-movies-subtitles-taker-svc.onrender.com",
  ),
  seriesTaker: pair(
    "SERIES_SUBTITLES_TAKER_URL",
    "https://taker-series-origin.auroraflix.cloud",
    "https://lumo-series-subtitles-taker-svc.onrender.com",
  ),
} satisfies Record<string, ServicePair>;

export const MOVIES_SVC_URL = SERVICES.movies.primary;
export const SERIES_SVC_URL = SERVICES.series.primary;
export const USER_SVC_URL = SERVICES.user.primary;
export const MOVIES_TAKER_URL = SERVICES.moviesTaker.primary;
export const SERIES_TAKER_URL = SERVICES.seriesTaker.primary;

/** The pair a URL belongs to (by its primary base), if any. */
export function servicePairFor(url: string, services: Record<string, ServicePair> = SERVICES): ServicePair | undefined {
  return Object.values(services).find((p) => url.startsWith(`${p.primary}/`) || url === p.primary);
}

/** fetch() for a service URL built from the constants above: Oracle, then Render. */
export function serviceFetch(
  url: string,
  init: RequestInit = {},
  options: { services?: Record<string, ServicePair>; fetchImpl?: typeof fetch } = {},
): Promise<Response> {
  const p = servicePairFor(url, options.services);
  if (!p) return (options.fetchImpl ?? fetch)(url, init);
  return gatewayFetch(url, init, { primary: p.primary, fallback: p.fallback, fetchImpl: options.fetchImpl });
}
