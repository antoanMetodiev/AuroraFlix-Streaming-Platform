/**
 * lib/rate-limit-notice — the browser notices our limiter's 429 on any fetch
 * and says how long to wait; other responses (and other 429s) are ignored.
 *
 *   npm test
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { RULES, rateLimitedResponse } from "./rate-limit.ts";
import { onRateLimited, rateLimitSeconds } from "./rate-limit-notice.ts";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("rateLimitSeconds", () => {
  it("reads the wait from our limiter's 429", () => {
    assert.equal(rateLimitSeconds(rateLimitedResponse(RULES.expensive)), 60);
    assert.equal(rateLimitSeconds(rateLimitedResponse(RULES.read)), 10);
  });

  it("ignores everything else", () => {
    assert.equal(rateLimitSeconds(new Response("ok")), null);
    // A 429 from a service (e.g. the daily subtitle-request limit) is not ours.
    assert.equal(rateLimitSeconds(new Response("{}", { status: 429, headers: { "Retry-After": "5" } })), null);
    assert.equal(rateLimitSeconds(new Response("{}", { status: 500, headers: { "X-Rate-Limited": "1" } })), null);
  });

  it("falls back to a minute when Retry-After is missing or junk", () => {
    const junk = new Response("{}", { status: 429, headers: { "X-Rate-Limited": "1", "Retry-After": "soon" } });
    assert.equal(rateLimitSeconds(junk), 60);
  });
});

describe("onRateLimited", () => {
  it("wraps fetch once, notifies on our 429 and hands the response back untouched", async () => {
    let calls = 0;
    const responses = [new Response("fine"), rateLimitedResponse(RULES.write)];
    const host = { fetch: (async () => responses[calls++]) as typeof fetch };
    const heard: number[] = [];
    const stop = onRateLimited((seconds) => heard.push(seconds), host);
    // A second subscriber must not wrap fetch again (would notify twice).
    const stop2 = onRateLimited(() => {}, host);

    const first = await host.fetch("/api/likes");
    assert.equal(await first.text(), "fine");
    const second = await host.fetch("/api/likes", { method: "POST" });
    assert.equal(second.status, 429);
    assert.deepEqual(await second.json(), { error: "rate_limited", retryAfter: 60 });
    assert.deepEqual(heard, [60]);

    stop();
    stop2();
    await host.fetch("/api/likes").catch(() => undefined);
    assert.deepEqual(heard, [60], "no calls after unsubscribing");
  });
});

describe("rate-limit toast wiring", () => {
  it("is mounted once in the site header", () => {
    assert.match(read("components/layout/site-header.tsx"), /<RateLimitToast \/>/);
  });

  it("explains it counts the whole connection and shows the seconds", () => {
    const dictionary = read("lib/i18n/dictionary.ts");
    assert.match(dictionary, /"rateLimit\.body"[\s\S]*?bg: "Броим заявките за цялата интернет връзка/);
    assert.match(dictionary, /"rateLimit\.retryIn": \{ en: "[^"]*\{seconds\}[^"]*", bg: "[^"]*\{seconds\}[^"]*" \}/);
    assert.match(read("components/layout/rate-limit-toast.tsx"), /t\("rateLimit\.retryIn", \{ seconds \}\)/);
  });

  it("the automatic order shows the limit message, not a generic error", () => {
    assert.match(read("components/movies/auto-order-notice.tsx"), /status === "limited" \? "common\.rateLimited"/);
  });
});
