/**
 * Whole-page HTML cache for actor pages, in the Worker (worker.ts), in front
 * of Next: a cached copy is answered without rendering anything. (Search
 * crawlers are kept off /actors/ by robots.txt since 2026-12-05: Googlebot
 * read ~47 000 a day for 0 visitors.)
 *
 * Only for visitors who see the same page as everyone else:
 *  - GET of a full page (`/actors/nm…`, no query), never an RSC/prefetch
 *    request (client navigations stay live);
 *  - not signed in (no Clerk session cookie) and not just after ordering
 *    something (the fresh-catalog cookie);
 *  - keyed by language (the page is rendered in one) and by the deployed
 *    Worker version: the HTML names this build's JS chunks, which a later
 *    deploy deletes.
 * Kept up to 6 hours, with the actor's cache tag (a:nm…), so a change to the actor, their
 * translation or their cast credits purges them at once (lib/cache-tags.ts).
 */
import { hasClerkSession } from "./auth/session-cookie.ts";
import { detectLocale } from "./i18n/detect-locale.ts";
import { LOCALE_COOKIE_NAME } from "./i18n/locale-cookie.ts";
import { LOCALE_HEADER } from "./html-cache.ts";

const FRESH_CATALOG_COOKIE = "aurora_fresh_catalog";

const CACHED_PATH = /^\/actors\/nm\d{5,10}$/;

export const PEOPLE_TTL_S = 6 * 60 * 60;

export type PageCachePlan = { key: string; ttl: number; tags: string[] };

export function parseCookies(header: string | null): { name: string; value: string }[] {
  if (!header) return [];
  return header.split(";").flatMap((part) => {
    const at = part.indexOf("=");
    if (at < 0) return [];
    return [{ name: part.slice(0, at).trim(), value: part.slice(at + 1).trim() }];
  });
}

/** Where (and for how long) this request's page may be cached, or null to render it as usual. */
export function pageCachePlan(request: { method: string; url: string; headers: Headers }, version: string): PageCachePlan | null {
  if (request.method !== "GET") return null;
  const url = new URL(request.url);
  if (url.search || !CACHED_PATH.test(url.pathname)) return null;

  const headers = request.headers;
  if (headers.get("rsc") || headers.get("next-router-prefetch") || headers.get("next-router-state-tree")) return null;
  if (!(headers.get("accept") ?? "").includes("text/html")) return null;

  const cookies = parseCookies(headers.get("cookie"));
  if (hasClerkSession(cookies) || cookies.some(({ name }) => name === FRESH_CATALOG_COOKIE)) return null;

  const keyed = headers.get(LOCALE_HEADER);
  const locale = keyed === "bg" || keyed === "en" ? keyed : detectLocale({
    savedLocale: cookies.find(({ name }) => name === LOCALE_COOKIE_NAME)?.value,
    userAgent: headers.get("user-agent"),
    country: headers.get("cf-ipcountry"),
    acceptLanguage: headers.get("accept-language"),
  });

  return {
    key: `${url.origin}/__page-cache/${encodeURIComponent(version || "dev")}/${locale}${url.pathname}`,
    ttl: PEOPLE_TTL_S,
    tags: [`a:${url.pathname.slice("/actors/".length)}`, "actors-all"],
  };
}

/** Whether a rendered response may be stored: a plain, complete HTML page. */
export function isStorable(response: Response): boolean {
  return (
    response.status === 200 &&
    Boolean(response.body) &&
    (response.headers.get("content-type") ?? "").includes("text/html") &&
    !response.headers.has("set-cookie")
  );
}

/** The headers a stored copy keeps: Cache API needs a public max-age; per-request ones go. */
export function storedHeaders(response: Response, ttl: number, tags: string[] = []): Headers {
  const headers = new Headers(response.headers);
  for (const name of ["set-cookie", "server-timing", "x-edge-cache", "vary"]) headers.delete(name);
  headers.set("cache-control", `public, max-age=${ttl}`);
  if (tags.length) headers.set("cache-tag", tags.join(","));
  return headers;
}

/** A cached copy as it goes to the browser: never kept by the browser itself, marked as a hit. */
export function servedFromCache(cached: Response): Response {
  const response = new Response(cached.body, cached);
  response.headers.set("cache-control", "private, no-cache, no-store, max-age=0, must-revalidate");
  response.headers.set("x-edge-cache", "HIT");
  response.headers.delete("cache-tag");
  return response;
}
