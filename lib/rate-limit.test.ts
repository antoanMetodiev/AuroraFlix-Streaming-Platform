/**
 * lib/rate-limit — per-IP limits for /api/* checked in worker.ts, which rule
 * each request gets, the 429 body, fail-open, and that wrangler.jsonc and the
 * UI stay in step.
 *
 *   npm test
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { RULES, checkRateLimit, rateLimitedResponse, ruleFor, type RateLimiter } from "./rate-limit.ts";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/** A binding that allows `allow` calls per key, then refuses; records the keys. */
function fakeLimiter(allow: number) {
  const counts = new Map<string, number>();
  const keys: string[] = [];
  const limiter: RateLimiter = {
    async limit({ key }) {
      keys.push(key);
      const n = (counts.get(key) ?? 0) + 1;
      counts.set(key, n);
      return { success: n <= allow };
    },
  };
  return { limiter, keys };
}

const req = (method: string, path: string, ip: string | null = "1.2.3.4") =>
  new Request(`https://auroraflix.cloud${path}`, {
    method,
    headers: ip ? { "cf-connecting-ip": ip } : {},
  });

describe("ruleFor", () => {
  it("leaves pages, assets and internal calls alone", () => {
    assert.equal(ruleFor("GET", "/"), null);
    assert.equal(ruleFor("GET", "/movies/details/the-matrix"), null);
    assert.equal(ruleFor("GET", "/actors/nm0000206"), null);
    assert.equal(ruleFor("GET", "/_next/static/chunk.js"), null);
    assert.equal(ruleFor("POST", "/api/internal/purge-cache"), null);
    assert.equal(ruleFor("OPTIONS", "/api/comments"), null);
    // Not a prefix trick: "/apiary" is not /api/.
    assert.equal(ruleFor("GET", "/apiary"), null);
  });

  it("puts every GET under /api/ on the read limit", () => {
    for (const path of ["/api/backend/search-movies-matching-results/x", "/api/subtitles/603", "/api/user/me", "/api/friends"]) {
      assert.equal(ruleFor("GET", path), RULES.read, path);
    }
    assert.equal(ruleFor("HEAD", "/api/geo"), RULES.read);
  });

  it("puts the costly POSTs on the strict limit", () => {
    for (const path of [
      "/api/backend/search-movies",
      "/api/backend/search-series",
      "/api/backend/check-for-new-episodes",
      "/api/backend/add-movies-by-actor/nm0000206",
      "/api/subtitles/request",
      "/api/assistant",
      "/api/contact",
    ]) {
      assert.equal(ruleFor("POST", path), RULES.expensive, path);
    }
  });

  it("does not confuse the order endpoint with the search reads", () => {
    // search-movies-matching-results is a GET read; a POST there is just a write.
    assert.equal(ruleFor("POST", "/api/backend/search-movies-matching-results/x"), RULES.write);
  });

  it("puts every other change on the write limit", () => {
    assert.equal(ruleFor("POST", "/api/comments"), RULES.write);
    assert.equal(ruleFor("PUT", "/api/comments/5/react"), RULES.write);
    assert.equal(ruleFor("DELETE", "/api/likes/abc"), RULES.write);
    assert.equal(ruleFor("PATCH", "/api/playlists/1"), RULES.write);
    assert.equal(ruleFor("PUT", "/api/watch-progress"), RULES.write);
    assert.equal(ruleFor("post", "/api/friends/requests"), RULES.write);
  });
});

describe("rateLimitedResponse", () => {
  it("is a 429 with our JSON, Retry-After and no caching", async () => {
    const response = rateLimitedResponse(RULES.expensive);
    assert.equal(response.status, 429);
    assert.equal(response.headers.get("Retry-After"), "60");
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.match(response.headers.get("Content-Type") ?? "", /application\/json/);
    assert.deepEqual(await response.json(), { error: "rate_limited", retryAfter: 60 });
  });
});

describe("checkRateLimit", () => {
  it("lets requests through up to the limit, then answers 429", async () => {
    const { limiter } = fakeLimiter(2);
    const env = { RL_EXPENSIVE: limiter };
    assert.equal(await checkRateLimit(req("POST", "/api/contact"), env), null);
    assert.equal(await checkRateLimit(req("POST", "/api/contact"), env), null);
    const third = await checkRateLimit(req("POST", "/api/contact"), env);
    assert.equal(third?.status, 429);
  });

  it("counts per IP and per rule", async () => {
    const { limiter, keys } = fakeLimiter(1);
    const env = { RL_EXPENSIVE: limiter, RL_WRITE: limiter, RL_READ: limiter };
    assert.equal(await checkRateLimit(req("POST", "/api/assistant", "1.1.1.1"), env), null);
    // Another visitor has their own counter.
    assert.equal(await checkRateLimit(req("POST", "/api/assistant", "2.2.2.2"), env), null);
    // Reading and commenting don't eat the strict budget.
    assert.equal(await checkRateLimit(req("GET", "/api/friends", "1.1.1.1"), env), null);
    assert.equal(await checkRateLimit(req("POST", "/api/comments", "1.1.1.1"), env), null);
    assert.deepEqual(keys, ["RL_EXPENSIVE:1.1.1.1", "RL_EXPENSIVE:2.2.2.2", "RL_READ:1.1.1.1", "RL_WRITE:1.1.1.1"]);
  });

  it("never touches the limiter for pages", async () => {
    const { limiter, keys } = fakeLimiter(0);
    assert.equal(await checkRateLimit(req("GET", "/movies"), { RL_READ: limiter }), null);
    assert.deepEqual(keys, []);
  });

  it("fails open: no binding, no IP, or a broken binding lets the request through", async () => {
    const { limiter } = fakeLimiter(0);
    assert.equal(await checkRateLimit(req("GET", "/api/geo"), undefined), null);
    assert.equal(await checkRateLimit(req("GET", "/api/geo"), {}), null);
    assert.equal(await checkRateLimit(req("GET", "/api/geo", null), { RL_READ: limiter }), null);
    const broken: RateLimiter = {
      limit: async () => {
        throw new Error("binding down");
      },
    };
    assert.equal(await checkRateLimit(req("GET", "/api/geo"), { RL_READ: broken }), null);
    assert.equal(await checkRateLimit(req("GET", "/api/geo"), { RL_READ: { nope: true } }), null);
  });
});

describe("wiring", () => {
  it("wrangler.jsonc declares every binding with the period RULES says", () => {
    const config = read("wrangler.jsonc");
    for (const rule of Object.values(RULES)) {
      const line = config.split("\n").find((l) => l.includes(`"name": "${rule.binding}"`));
      assert.ok(line, `${rule.binding} missing in wrangler.jsonc ratelimits`);
      assert.match(line, new RegExp(`"period": ${rule.period}\\b`), `${rule.binding} period`);
      assert.match(line, new RegExp(`"limit": ${rule.limit}\\b`), `${rule.binding} limit`);
    }
  });

  it("worker.ts checks the limit before rendering", () => {
    const worker = read("worker.ts");
    const check = worker.indexOf("checkRateLimit(request, env)");
    assert.ok(check > 0, "worker.ts must call checkRateLimit");
    assert.ok(check < worker.indexOf("pageCachePlan(request"), "limit before the page cache and render");
  });

  it("the UI shows our message on a 429", () => {
    assert.match(read("lib/i18n/dictionary.ts"), /"common\.rateLimited"/);
    assert.match(read("components/movies/details/comments-section.tsx"), /common\.rateLimited/);
    assert.match(read("components/order/order-form.tsx"), /common\.rateLimited/);
    assert.match(read("components/movies/details/subtitle-request.tsx"), /"rate_limited"/);
    assert.match(read("components/assistant/assistant-panel.tsx"), /status === 429/);
  });
});
