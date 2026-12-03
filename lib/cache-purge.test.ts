/**
 * lib/cache-purge — the endpoint the catalog services call to purge cache
 * tags at Cloudflare. fetch is faked; nothing leaves the machine.
 *
 *   npm test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { handlePurge, sameSecret } from "./cache-purge.ts";

const env = { zoneId: "zone123", token: "tok", secret: "s3cret" };

type Call = { url: string; init: RequestInit };
function fakeFetch(status: number, body: unknown) {
  const calls: Call[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  return { calls, impl };
}

describe("handlePurge", () => {
  it("purges the tags at the zone with the token", async () => {
    const f = fakeFetch(200, { success: true, errors: [] });
    const result = await handlePurge("s3cret", { tags: ["m:1", "movies", "m:1"] }, env, f.impl);
    assert.equal(result.status, 200);
    assert.deepEqual(result.body, { purged: ["m:1", "movies"] });
    assert.equal(f.calls.length, 1);
    assert.equal(f.calls[0].url, "https://api.cloudflare.com/client/v4/zones/zone123/purge_cache");
    assert.equal((f.calls[0].init.headers as Record<string, string>).Authorization, "Bearer tok");
    assert.deepEqual(JSON.parse(String(f.calls[0].init.body)), { tags: ["m:1", "movies"] });
  });

  it("refuses a wrong or missing secret without calling Cloudflare", async () => {
    for (const secret of ["nope", "", null, "s3cret "]) {
      const f = fakeFetch(200, { success: true });
      const result = await handlePurge(secret, { tags: ["m:1"] }, env, f.impl);
      assert.equal(result.status, 403, String(secret));
      assert.equal(f.calls.length, 0);
    }
  });

  it("refuses when the server has no secret set (never open by accident)", async () => {
    const f = fakeFetch(200, { success: true });
    assert.equal((await handlePurge("", { tags: ["m:1"] }, { ...env, secret: "" }, f.impl)).status, 403);
    assert.equal(f.calls.length, 0);
  });

  it("503 when the token or zone is missing", async () => {
    const f = fakeFetch(200, { success: true });
    assert.equal((await handlePurge("s3cret", { tags: ["m:1"] }, { ...env, token: undefined }, f.impl)).status, 503);
    assert.equal((await handlePurge("s3cret", { tags: ["m:1"] }, { ...env, zoneId: "" }, f.impl)).status, 503);
    assert.equal(f.calls.length, 0);
  });

  it("400 on bad bodies and foreign tags", async () => {
    const f = fakeFetch(200, { success: true });
    const tooMany = Array.from({ length: 101 }, (_, i) => `m:${i}`);
    for (const body of [null, {}, { tags: [] }, { tags: "m:1" }, { tags: ["everything"] }, { tags: ["m:1", "*"] }, { tags: tooMany }]) {
      assert.equal((await handlePurge("s3cret", body, env, f.impl)).status, 400, JSON.stringify(body).slice(0, 60));
    }
    assert.equal(f.calls.length, 0);
  });

  it("100 tags is fine", async () => {
    const f = fakeFetch(200, { success: true });
    const tags = Array.from({ length: 100 }, (_, i) => `s:${i}`);
    assert.equal((await handlePurge("s3cret", { tags }, env, f.impl)).status, 200);
  });

  it("Cloudflare's rate limit comes back as 429 so the service retries", async () => {
    const byStatus = fakeFetch(429, { success: false, errors: [{ code: 971, message: "Please wait and consider throttling your request speed" }] });
    assert.equal((await handlePurge("s3cret", { tags: ["m:1"] }, env, byStatus.impl)).status, 429);
    const byCode = fakeFetch(200, { success: false, errors: [{ code: 1134, message: "rate limited" }] });
    assert.equal((await handlePurge("s3cret", { tags: ["m:1"] }, env, byCode.impl)).status, 429);
  });

  it("other Cloudflare failures are 502", async () => {
    const f = fakeFetch(403, { success: false, errors: [{ code: 10000, message: "Authentication error" }] });
    const result = await handlePurge("s3cret", { tags: ["m:1"] }, env, f.impl);
    assert.equal(result.status, 502);
    assert.equal((result.body.errors as unknown[]).length, 1);
  });

  it("network errors are 502, never a throw", async () => {
    const impl = (async () => {
      throw new Error("ECONNRESET");
    }) as unknown as typeof fetch;
    const result = await handlePurge("s3cret", { tags: ["m:1"] }, env, impl);
    assert.equal(result.status, 502);
  });
});

describe("sameSecret", () => {
  it("compares whole strings", () => {
    assert.ok(sameSecret("abc", "abc"));
    assert.ok(!sameSecret("abc", "abd"));
    assert.ok(!sameSecret("abc", "abcd"));
    assert.ok(!sameSecret("", ""));
  });
});
