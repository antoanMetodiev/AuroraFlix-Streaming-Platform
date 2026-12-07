/**
 * lib/html-cache + lib/html-cache-rules — Cloudflare's page cache for
 * signed-out visitors: the language key, what may be cached, tags, and the
 * zone rules made from the same lists.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BOT_AGENT_WORDS } from "./i18n/bot-agents.ts";
import { detectLocale } from "./i18n/detect-locale.ts";
import {
  HTML_TTL_S,
  NO_CDN_CACHE,
  cacheHeaders,
  hasPersonalCookie,
  htmlCachePlan,
  htmlTags,
  isCachedPath,
  isStorableHtml,
  takeLocaleParam,
} from "./html-cache.ts";
import { bulgarianExpression, cacheRule, candidateExpression, localeRules } from "./html-cache-rules.ts";
import { isValidTag } from "./cache-tags.ts";

const hdr = (h: Record<string, string>) => (name: string) => h[name.toLowerCase()] ?? null;

describe("takeLocaleParam", () => {
  it("takes the rule's value (first) out of the URL and keeps the rest", () => {
    assert.deepEqual(takeLocaleParam("/movies?__lc=bg&page=2"), { path: "/movies?page=2", locale: "bg" });
    assert.deepEqual(takeLocaleParam("/?__lc=en&"), { path: "/", locale: "en" });
    assert.deepEqual(takeLocaleParam("/series/1?__lc=bg&a=1&__lc=en"), { path: "/series/1?a=1", locale: "bg" });
  });
  it("a visitor's own value after the rule's never wins", () => {
    assert.equal(takeLocaleParam("/?__lc=en&__lc=bg").locale, "en");
  });
  it("no param = untouched; a bad value = no language (nothing cached)", () => {
    assert.deepEqual(takeLocaleParam("/movies?page=2"), { path: "/movies?page=2", locale: null });
    assert.deepEqual(takeLocaleParam("/movies"), { path: "/movies", locale: null });
    assert.deepEqual(takeLocaleParam("/?__lc=el&x=1"), { path: "/?x=1", locale: null });
  });
});

describe("which pages", () => {
  it("public catalog pages only", () => {
    for (const p of ["/", "/movies", "/movies/Dracula-1246049", "/series/114472", "/series/genres/drama", "/actors/nm0000138", "/week", "/dmca"]) assert.ok(isCachedPath(p), p);
    for (const p of ["/watchlist", "/playlists", "/friends", "/account/subscription", "/order", "/sign-in", "/admin/oracle", "/api/backend/x", "/actors"]) assert.ok(!isCachedPath(p), p);
  });

  it("any Clerk or fresh-catalog cookie = personal (even a signed-out Clerk cookie)", () => {
    assert.equal(hasPersonalCookie("auroraflix_locale=bg; ph=1"), false);
    assert.equal(hasPersonalCookie(null), false);
    assert.ok(hasPersonalCookie("a=1; __client_uat=0"));
    assert.ok(hasPersonalCookie("__client_uat_Ab12=1700000000"));
    assert.ok(hasPersonalCookie("__session=eyJ"));
    assert.ok(hasPersonalCookie("aurora_fresh_catalog=1"));
  });
});

describe("htmlCachePlan", () => {
  const plan = (over: Partial<Parameters<typeof htmlCachePlan>[0]> = {}, h: Record<string, string> = {}) =>
    htmlCachePlan({ method: "GET", path: "/movies/Dracula-1246049", locale: "bg", header: hdr(h), ...over });

  it("a signed-out page load with a language is cached for an hour with the title's tag", () => {
    assert.deepEqual(plan(), { ttl: HTML_TTL_S, tags: ["m:1246049", "movies-all", "html"] });
  });
  it("never without the language key, never for client navigations, never personal", () => {
    assert.equal(plan({ locale: null }), null);
    assert.equal(plan({ method: "POST" }), null);
    assert.equal(plan({ path: "/movies/x-1?_rsc=abc" }), null);
    assert.equal(plan({}, { rsc: "1" }), null);
    assert.equal(plan({}, { "next-router-prefetch": "1" }), null);
    assert.equal(plan({}, { cookie: "__client_uat=1765000000" }), null);
    assert.equal(plan({ path: "/watchlist" }), null);
  });
});

describe("htmlTags", () => {
  it("title pages carry the title's tag; lists the list tags; all carry html", () => {
    assert.deepEqual(htmlTags("/movies/The%20Hitcher-8398"), ["m:8398", "movies-all", "html"]);
    assert.deepEqual(htmlTags("/series/114472"), ["s:114472", "series-all", "html"]);
    assert.deepEqual(htmlTags("/actors/nm0000138"), ["a:nm0000138", "actors-all", "html"]);
    assert.deepEqual(htmlTags("/movies"), ["movies", "movies-all", "html"]);
    assert.deepEqual(htmlTags("/series/genres/drama"), ["series", "series-all", "html"]);
    assert.deepEqual(htmlTags("/movies/search/batman"), ["movies", "movies-all", "html"]);
    assert.deepEqual(htmlTags("/"), ["movies", "series", "movies-all", "series-all", "html"]);
    assert.deepEqual(htmlTags("/dmca"), ["html"]);
  });
  it("every tag is one the purge endpoint accepts", () => {
    for (const p of ["/", "/movies/a-1", "/series/2", "/actors/nm1", "/week", "/privacy", "/series/bg-audio"]) for (const t of htmlTags(p)) assert.ok(isValidTag(t), t);
  });
});

describe("responses", () => {
  it("only a 200 HTML page without Set-Cookie is shared", () => {
    assert.ok(isStorableHtml(200, hdr({ "content-type": "text/html; charset=utf-8" })));
    assert.ok(!isStorableHtml(404, hdr({ "content-type": "text/html" })));
    assert.ok(!isStorableHtml(200, hdr({ "content-type": "application/json" })));
    assert.ok(!isStorableHtml(200, hdr({ "content-type": "text/html", "set-cookie": "a=1" })));
  });
  it("headers: Cloudflare-only TTL (allowed directives) + tags; otherwise no-store", () => {
    assert.deepEqual(cacheHeaders({ ttl: 3600, tags: ["m:1", "html"] }), { "cloudflare-cdn-cache-control": "public, s-maxage=3600", "cache-tag": "m:1,html" });
    assert.deepEqual(NO_CDN_CACHE, { "cloudflare-cdn-cache-control": "no-store" });
  });
});

describe("Cloudflare rules", () => {
  it("the candidate expression names every page, the host and every personal cookie", () => {
    const e = candidateExpression();
    for (const s of ['"/movies"', '"/series"', '"/actors/"', '"/week"', '"/"', "__client_uat", "__session", "aurora_fresh_catalog", "_rsc", "auroraflix.cloud", '"GET"']) assert.ok(e.includes(s), s);
  });

  it("the language rule mirrors detectLocale for every bot word", () => {
    const e = bulgarianExpression();
    for (const w of BOT_AGENT_WORDS) {
      assert.ok(e.includes(`contains "${w}"`), w);
      assert.equal(detectLocale({ savedLocale: undefined, userAgent: `X ${w.toUpperCase()} Y`, country: "US", acceptLanguage: null }), "bg", w);
    }
    assert.ok(e.includes('auroraflix_locale=bg') && e.includes('auroraflix_locale=en') && e.includes('"BG"'));
  });

  it("rewrites put the language first; bg and en are exact opposites; the cache rule needs it", () => {
    const [bg, en] = localeRules();
    assert.equal(bg.expression, `${candidateExpression()} and ${bulgarianExpression()}`);
    assert.equal(en.expression, `${candidateExpression()} and not ${bulgarianExpression()}`);
    assert.deepEqual(bg.action_parameters, { uri: { query: { expression: 'concat("__lc=bg&", http.request.uri.query)' } } });
    assert.ok(cacheRule().expression.endsWith('(http.request.uri.query contains "__lc=")'));
    assert.deepEqual((cacheRule().action_parameters as { edge_ttl: unknown }).edge_ttl, { mode: "respect_origin" });
  });
});

describe("localeKeyedRequest (the Worker fallback)", async () => {
  const { localeKeyedRequest } = await import("./html-cache.ts");
  it("takes __lc out and passes the language on", () => {
    const r = localeKeyedRequest(new Request("https://auroraflix.cloud/movies?__lc=en&page=2", { headers: { cookie: "a=1" } }));
    assert.equal(r.url, "https://auroraflix.cloud/movies?page=2");
    assert.equal(r.headers.get("x-aurora-locale"), "en");
    assert.equal(r.headers.get("cookie"), "a=1");
  });
  it("a visitor's own X-Aurora-Locale is dropped; plain requests stay the same object", () => {
    const spoofed = localeKeyedRequest(new Request("https://auroraflix.cloud/", { headers: { "x-aurora-locale": "en" } }));
    assert.equal(spoofed.headers.get("x-aurora-locale"), null);
    const plain = new Request("https://auroraflix.cloud/movies");
    assert.equal(localeKeyedRequest(plain), plain);
  });
});
