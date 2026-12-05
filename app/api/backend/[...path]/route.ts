import { NextResponse, type NextRequest } from "next/server";
import { API_BASE_URL } from "@/lib/config";
import { gatewayFetch } from "@/lib/gateway-fetch";
import { recordServed } from "@/lib/served-by";
import { getRequestLocale } from "@/lib/i18n/request-locale";
import { FRESH_CATALOG_COOKIE } from "@/lib/fresh-catalog";
import { edgeCache, isCacheableBody } from "@/lib/edge-cache";
import { cacheTagHeader, cacheTags } from "@/lib/cache-tags";

/**
 * Public catalog reads that are the same for every visitor (in one language)
 * and are kept in the Worker's edge cache for this many seconds, keyed by the
 * full gateway URL — so a hover preview or a search suggestion someone else
 * already asked for never reaches Render. Same TTLs as lib/api.ts. Anything
 * not listed here (comments, reactions, every POST) always goes to the origin.
 */
const CACHEABLE: [RegExp, number][] = [
  [/^(search-movies-matching-results|search-series-matching-results)\//, 5 * 60],
  [/^(suggest-movie-actors|suggest-series-actors)$/, 60 * 60],
  [/^(get-movie-details|get-series-details|get-movie-titles|get-series-titles)$/, 60 * 60],
  [/^actor\//, 6 * 60 * 60],
];

/**
 * The backend's Origin allowlist covers the old Vite dev server (localhost:5173)
 * and production, but not this app's dev/prod origins — direct browser fetches
 * get a 403. Server-to-server requests have no Origin header and aren't affected,
 * so this route proxies the handful of genuinely client-side calls (live search
 * suggestions, "check for new episodes", actor latest-works, etc.) through our
 * own same-origin API instead of hitting the gateway directly from the browser.
 */
async function proxy(request: NextRequest, path: string[]) {
  // GETs carry the visitor's language, like lib/api.ts does for server calls
  // (live search suggestions then show the translated titles).
  const search = new URLSearchParams(request.nextUrl.search);
  if (request.method === "GET" && !search.has("lang")) {
    const locale = await getRequestLocale();
    if (locale !== "en") search.set("lang", locale);
  }
  const query = search.toString();
  const targetUrl = `${API_BASE_URL}/${path.join("/")}${query ? `?${query}` : ""}`;

  const joined = path.join("/");
  const ttl = request.method === "GET" ? CACHEABLE.find(([pattern]) => pattern.test(joined))?.[1] : undefined;
  const cache = ttl ? edgeCache() : null;
  // Whoever just ordered a title reads past the cache (lib/fresh-catalog.ts).
  if (cache && !request.cookies.has(FRESH_CATALOG_COOKIE)) {
    const hit = await cache.match(targetUrl).catch(() => undefined);
    // Read whole, not streamed through: a cached body passed on as a stream
    // sometimes reached the browser empty.
    const cached = hit ? await hit.text().catch(() => "") : "";
    if (cached) recordServed("cache", targetUrl);
    if (cached) return new NextResponse(cached, { status: 200, headers: { "Content-Type": hit?.headers.get("content-type") ?? "application/json", "X-Edge-Cache": "HIT" } });
  }

  const init: RequestInit = { method: request.method };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.headers = { "Content-Type": "application/json" };
    init.body = await request.text();
  }

  try {
    // Which gateway answered (Oracle or the Render backup) — visible in DevTools.
    let served = "oracle";
    const response = await gatewayFetch(targetUrl, init, { onServed: (gateway) => (served = gateway) });
    const body = await response.text();
    if (cache && response.ok && isCacheableBody(parseJson(body))) {
      await cache
        .put(
          targetUrl,
          new Response(body, {
            headers: {
              "Content-Type": response.headers.get("content-type") ?? "application/json",
              "Cache-Control": `public, max-age=${ttl}`,
              // Purged by the catalog services when this data changes (lib/cache-tags.ts).
              "Cache-Tag": cacheTagHeader(cacheTags(joined, search)),
            },
          })
        )
        .catch(() => {});
    }
    return new NextResponse(body, {
      status: response.status,
      headers: { "Content-Type": response.headers.get("content-type") ?? "application/json", "X-Gateway": served, "X-Edge-Cache": cache ? (request.cookies.has(FRESH_CATALOG_COOKIE) ? "BYPASS" : "MISS") : "NONE" },
    });
  } catch {
    return NextResponse.json({ error: "Upstream request failed" }, { status: 502 });
  }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  return proxy(request, path);
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  return proxy(request, path);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
