import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CRAWLER_TTL_S, PEOPLE_TTL_S, isStorable, pageCachePlan, servedFromCache, storedHeaders } from "./page-cache.ts";

const GOOGLEBOT = "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";

function req(path: string, headers: Record<string, string> = {}, method = "GET") {
  return { method, url: `https://auroraflix.cloud${path}`, headers: new Headers({ accept: "text/html,application/xhtml+xml", "user-agent": CHROME, "cf-ipcountry": "BG", ...headers }) };
}

describe("pageCachePlan", () => {
  it("caches an actor page for people for an hour, per language and deploy", () => {
    const plan = pageCachePlan(req("/actors/nm1500155"), "v1");
    assert.deepEqual(plan, { key: "https://auroraflix.cloud/__page-cache/v1/bg/people/actors/nm1500155", ttl: PEOPLE_TTL_S, tags: ["a:nm1500155", "actors-all"] });
    assert.equal(pageCachePlan(req("/actors/nm1500155", { "cf-ipcountry": "DE" }), "v1")?.key, "https://auroraflix.cloud/__page-cache/v1/en/people/actors/nm1500155");
    assert.equal(pageCachePlan(req("/actors/nm1500155", { cookie: "auroraflix_locale=en" }), "v1")?.key.includes("/en/"), true);
    assert.notEqual(pageCachePlan(req("/actors/nm1500155"), "v2")?.key, plan?.key);
  });

  it("gives search crawlers a week-old copy (in Bulgarian), apart from people's", () => {
    const plan = pageCachePlan(req("/actors/nm1500155", { "user-agent": GOOGLEBOT, "cf-ipcountry": "US" }), "v1");
    assert.deepEqual(plan, { key: "https://auroraflix.cloud/__page-cache/v1/bg/crawler/actors/nm1500155", ttl: CRAWLER_TTL_S, tags: ["a:nm1500155", "actors-all"] });
  });

  it("renders live for signed-in visitors and right after an order", () => {
    assert.equal(pageCachePlan(req("/actors/nm1500155", { cookie: "__client_uat=1733400000" }), "v1"), null);
    assert.equal(pageCachePlan(req("/actors/nm1500155", { cookie: "__client_uat_abc=1733400000; x=1" }), "v1"), null);
    assert.equal(pageCachePlan(req("/actors/nm1500155", { cookie: "aurora_fresh_catalog=1" }), "v1"), null);
    // signed out (clerk sets 0) is anonymous again
    assert.notEqual(pageCachePlan(req("/actors/nm1500155", { cookie: "__client_uat=0" }), "v1"), null);
  });

  it("leaves everything else alone", () => {
    for (const path of ["/", "/movies", "/actors/3f2c-uuid", "/actors/nm1500155?x=1", "/actors/nm1500155/extra", "/api/actors/nm1500155"]) {
      assert.equal(pageCachePlan(req(path), "v1"), null, path);
    }
    assert.equal(pageCachePlan(req("/actors/nm1500155", {}, "POST"), "v1"), null);
    assert.equal(pageCachePlan(req("/actors/nm1500155", { rsc: "1" }), "v1"), null);
    assert.equal(pageCachePlan(req("/actors/nm1500155", { "next-router-prefetch": "1" }), "v1"), null);
    assert.equal(pageCachePlan(req("/actors/nm1500155", { accept: "*/*" }), "v1"), null);
  });
});

describe("storing and serving", () => {
  const html = (init: ResponseInit = {}) => new Response("<html></html>", { status: 200, ...init, headers: { "content-type": "text/html; charset=utf-8", ...(init.headers as Record<string, string>) } });

  it("stores only complete, cookie-free HTML 200s", () => {
    assert.equal(isStorable(html()), true);
    assert.equal(isStorable(html({ status: 404 })), false);
    assert.equal(isStorable(html({ headers: { "set-cookie": "a=b" } })), false);
    assert.equal(isStorable(new Response("{}", { headers: { "content-type": "application/json" } })), false);
  });

  it("stored copies drop per-request headers and carry the TTL", () => {
    const headers = storedHeaders(html({ headers: { "server-timing": 'gw;desc="x"', "cache-control": "private, no-store", vary: "RSC, Next-Router-State-Tree" } }), 3600);
    assert.equal(headers.get("server-timing"), null);
    assert.equal(headers.get("vary"), null);
    assert.equal(headers.get("cache-control"), "public, max-age=3600");
    assert.equal(headers.get("cache-tag"), null);
    assert.equal(storedHeaders(html(), 60, ["a:nm1", "actors-all"]).get("cache-tag"), "a:nm1,actors-all");
  });

  it("a hit is marked and never kept by the browser", () => {
    const response = servedFromCache(new Response("<html></html>", { headers: { "cache-control": "public, max-age=3600" } }));
    assert.equal(response.headers.get("x-edge-cache"), "HIT");
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  });
});
