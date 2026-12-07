/**
 * Whole pages for signed-out visitors, kept by Cloudflare's CDN in front of the
 * Oracle VM ("the shop window"): a cached page is answered by Cloudflare and
 * never reaches the server.
 *
 * The catch: one address is rendered in two languages (cookie, else country),
 * and the Free plan can't key the cache by cookie or country. So a Cloudflare
 * URL rewrite rule (lib/html-cache-rules.ts) puts the language into the query
 * as `__lc=bg|en` before the cache lookup; the cache then keeps one copy per
 * language, and the server renders exactly the language the key names:
 * deploy/oracle/front.mjs (and worker.ts on the fallback) take `__lc` out of
 * the URL and pass it on as the X-Aurora-Locale header, which
 * lib/i18n/request-locale.ts obeys.
 *
 * Only plain page loads by visitors without a Clerk cookie are cached (never
 * client navigations, never signed-in or "just ordered" visitors), only 200
 * HTML, for an hour, with cache tags: the catalog services' instant purge
 * (lib/cache-tags.ts) drops a title's page within ~15 s of a change, and
 * every server start drops all pages (`html`): they name that build's JS files.
 *
 * No imports: front.mjs (plain Node) loads this file as it is.
 */

export const LOCALE_PARAM = "__lc";
export const LOCALE_HEADER = "x-aurora-locale";
export const CDN_CACHE_HEADER = "cloudflare-cdn-cache-control";
export const HTML_TAG = "html";
export const HTML_TTL_S = 60 * 60;

type HtmlLocale = "bg" | "en";
const isHtmlLocale = (value: unknown): value is HtmlLocale => value === "bg" || value === "en";

/**
 * Pages the same for every signed-out visitor. Personal pages (watchlist,
 * playlists, friends, account, ordering, sign-in) and everything else stay
 * uncached. The Cloudflare rules use the same list.
 */
export const CACHED_PREFIXES = ["/movies", "/series", "/actors/"] as const;
export const CACHED_EXACT = ["/", "/week", "/dmca", "/privacy", "/contact"] as const;

/** Cookies that mean "this visitor may see a page of their own". */
export const PERSONAL_COOKIES = ["__client_uat", "__session", "aurora_fresh_catalog"] as const;

export function isCachedPath(pathname: string): boolean {
  return (CACHED_EXACT as readonly string[]).includes(pathname) || CACHED_PREFIXES.some((p) => pathname.startsWith(p));
}

/** Conservative: any Clerk cookie (even a signed-out one) or the fresh-catalog cookie. */
export function hasPersonalCookie(cookieHeader: string | null | undefined): boolean {
  if (!cookieHeader) return false;
  return cookieHeader.split(";").some((part) => {
    const name = part.split("=")[0].trim();
    return PERSONAL_COOKIES.some((c) => name === c || name.startsWith(`${c}_`));
  });
}

/**
 * Takes `__lc` out of a request path ("/movies?__lc=bg&page=2"): the path
 * without it and the language it named. The rule puts the right value first,
 * so the first one wins (a visitor's own `?__lc=` comes after it).
 */
export function takeLocaleParam(pathWithQuery: string): { path: string; locale: HtmlLocale | null } {
  const q = pathWithQuery.indexOf("?");
  if (q < 0) return { path: pathWithQuery, locale: null };
  const pathname = pathWithQuery.slice(0, q);
  const parts = pathWithQuery.slice(q + 1).split("&");
  let locale: HtmlLocale | null = null;
  let seen = false;
  const kept: string[] = [];
  for (const part of parts) {
    if (part === "") continue;
    const [name, value = ""] = part.split("=");
    if (name === LOCALE_PARAM) {
      if (!seen) {
        seen = true;
        if (isHtmlLocale(value)) locale = value;
      }
      continue;
    }
    kept.push(part);
  }
  if (!seen) return { path: pathWithQuery, locale: null };
  return { path: kept.length ? `${pathname}?${kept.join("&")}` : pathname, locale };
}

/** Cache tags of a page, so the catalog purge reaches it (lib/cache-tags.ts). */
export function htmlTags(pathname: string): string[] {
  const id = (s: string) => s.match(/(?:^|-)(\d{1,12})$/)?.[1];
  const segs = pathname.split("/").filter(Boolean).map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });
  const both = ["movies", "series", "movies-all", "series-all", HTML_TAG];
  if (segs.length === 0 || pathname === "/week") return both;
  const [head, second] = segs;
  if (head === "movies" || head === "series") {
    const letter = head === "movies" ? "m" : "s";
    const special = second === undefined || second === "bg-audio" || second === "genres" || second === "search";
    if (!special && segs.length === 2) {
      const tmdb = id(second);
      if (tmdb) return [`${letter}:${tmdb}`, `${head}-all`, HTML_TAG];
    }
    return [head, `${head}-all`, HTML_TAG];
  }
  if (head === "actors" && second && /^nm\d{1,12}$/.test(second)) return [`a:${second}`, "actors-all", HTML_TAG];
  return [HTML_TAG];
}

export type HtmlCachePlan = { ttl: number; tags: string[] };

/**
 * Whether this request's page may go into Cloudflare's cache. `locale` is what
 * takeLocaleParam found: without it the rule did not pick the request, and
 * nothing is cached (the cache key would not say the language).
 */
export function htmlCachePlan(req: {
  method: string | undefined;
  path: string;
  locale: HtmlLocale | null;
  header: (name: string) => string | null | undefined;
}): HtmlCachePlan | null {
  if (!req.locale || req.method !== "GET") return null;
  const pathname = req.path.split("?")[0];
  if (!isCachedPath(pathname) || req.path.includes("_rsc=")) return null;
  if (req.header("rsc") || req.header("next-router-prefetch") || req.header("next-router-state-tree")) return null;
  if (hasPersonalCookie(req.header("cookie"))) return null;
  return { ttl: HTML_TTL_S, tags: htmlTags(pathname) };
}

/** A complete page fit to share: 200, HTML, no cookie being set. */
export function isStorableHtml(status: number | undefined, header: (name: string) => string | string[] | null | undefined): boolean {
  const type = header("content-type");
  return status === 200 && typeof type === "string" && type.includes("text/html") && !header("set-cookie");
}

/** The response headers that let Cloudflare keep the page (the browser still never does). */
export function cacheHeaders(plan: HtmlCachePlan): Record<string, string> {
  return { [CDN_CACHE_HEADER]: `public, s-maxage=${plan.ttl}`, "cache-tag": plan.tags.join(",") };
}

/** For every other response to a request the rule marked: never kept. */
export const NO_CDN_CACHE = { [CDN_CACHE_HEADER]: "no-store" } as const;

/**
 * The same for the Worker (worker.ts, when it serves instead of the VM): the
 * request without `__lc`, its language as X-Aurora-Locale (a visitor's own
 * X-Aurora-Locale never gets through).
 */
export function localeKeyedRequest(request: Request): Request {
  const url = new URL(request.url);
  const original = url.pathname + url.search;
  const { path, locale } = takeLocaleParam(original);
  if (path === original && !request.headers.has(LOCALE_HEADER)) return request;
  const headers = new Headers(request.headers);
  headers.delete(LOCALE_HEADER);
  if (locale) headers.set(LOCALE_HEADER, locale);
  if (path === original || (request.method !== "GET" && request.method !== "HEAD")) return new Request(request, { headers });
  return new Request(new URL(path, url.origin), { method: request.method, headers, redirect: request.redirect, signal: request.signal });
}
