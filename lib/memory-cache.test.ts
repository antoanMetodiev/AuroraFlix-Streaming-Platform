/**
 * lib/memory-cache — the Node server's stand-in for the Worker's edge cache:
 * lifetimes from Cache-Control, tag purge, LRU bound, and the purge route's
 * handler purging it.
 *
 *   npm test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MemoryCache, memoryCache } from "./memory-cache.ts";
import { handlePurge } from "./cache-purge.ts";

const json = (data: unknown, maxAge: number, tags = "") =>
  new Response(JSON.stringify(data), {
    headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${maxAge}`, ...(tags ? { "Cache-Tag": tags } : {}) },
  });

describe("MemoryCache", () => {
  it("returns what was put, until max-age runs out", async () => {
    let now = 1_000_000;
    const cache = new MemoryCache(() => now);
    await cache.put("https://g/x?lang=bg", json({ a: 1 }, 60));
    const hit = await cache.match("https://g/x?lang=bg");
    assert.deepEqual(await hit?.json(), { a: 1 });
    assert.equal(hit?.headers.get("content-type"), "application/json");
    // Every match hands out a new Response (bodies can be read each time).
    assert.deepEqual(await (await cache.match("https://g/x?lang=bg"))?.json(), { a: 1 });
    now += 60_000;
    assert.equal(await cache.match("https://g/x?lang=bg"), undefined);
    assert.equal(cache.size, 0);
  });

  it("keys by the full URL (language and filters stay apart)", async () => {
    const cache = new MemoryCache();
    await cache.put("https://g/x", json("en", 60));
    await cache.put("https://g/x?lang=bg", json("bg", 60));
    assert.equal(await (await cache.match("https://g/x"))?.json(), "en");
    assert.equal(await (await cache.match(new Request("https://g/x?lang=bg")))?.json(), "bg");
  });

  it("stores nothing without a lifetime or with a failed status", async () => {
    const cache = new MemoryCache();
    await cache.put("https://g/a", new Response("x", { headers: { "Cache-Control": "no-store" } }));
    await cache.put("https://g/b", new Response("x", { status: 500, headers: { "Cache-Control": "max-age=60" } }));
    assert.equal(cache.size, 0);
  });

  it("purges by tag, leaving the rest", async () => {
    const cache = new MemoryCache();
    await cache.put("https://g/m1", json(1, 600, "m:603,movies"));
    await cache.put("https://g/s1", json(2, 600, "s:1396,series"));
    await cache.put("https://g/m2", json(3, 600, "movies-all"));
    assert.equal(cache.purgeTags(["m:603", "movies-all"]), 2);
    assert.equal(await cache.match("https://g/m1"), undefined);
    assert.equal(await cache.match("https://g/m2"), undefined);
    assert.ok(await cache.match("https://g/s1"));
  });

  it("delete drops one entry", async () => {
    const cache = new MemoryCache();
    await cache.put("https://g/d", json(1, 60));
    assert.equal(await cache.delete("https://g/d"), true);
    assert.equal(await cache.delete("https://g/d"), false);
  });

  it("keeps at most maxEntries, dropping the least recently used", async () => {
    const cache = new MemoryCache(Date.now, 2);
    await cache.put("https://g/1", json(1, 60));
    await cache.put("https://g/2", json(2, 60));
    await cache.match("https://g/1"); // 1 is now the most recent
    await cache.put("https://g/3", json(3, 60));
    assert.equal(cache.size, 2);
    assert.equal(await cache.match("https://g/2"), undefined);
    assert.ok(await cache.match("https://g/1"));
    assert.ok(await cache.match("https://g/3"));
  });
});

describe("memoryCache()", () => {
  it("exists only on the Node server (AURORA_MEMORY_CACHE=1) and is one per process", () => {
    const before = process.env.AURORA_MEMORY_CACHE;
    try {
      delete process.env.AURORA_MEMORY_CACHE;
      assert.equal(memoryCache(), null);
      process.env.AURORA_MEMORY_CACHE = "1";
      const a = memoryCache();
      assert.ok(a);
      assert.equal(memoryCache(), a);
    } finally {
      if (before === undefined) delete process.env.AURORA_MEMORY_CACHE;
      else process.env.AURORA_MEMORY_CACHE = before;
    }
  });
});

describe("handlePurge with the memory cache", () => {
  const neverCalled = (async () => {
    throw new Error("Cloudflare must not be called");
  }) as unknown as typeof fetch;

  it("purges memory and answers 200 when Cloudflare isn't configured", async () => {
    const cache = new MemoryCache();
    await cache.put("https://g/m", json(1, 600, "m:603"));
    const result = await handlePurge("s", { tags: ["m:603"] }, { secret: "s", memory: cache }, neverCalled);
    assert.equal(result.status, 200);
    assert.deepEqual(result.body, { purged: ["m:603"], memoryPurged: 1, cloudflare: false }, "says Cloudflare was not purged");
    assert.equal(cache.size, 0);
  });

  it("purges memory and Cloudflare when both are there", async () => {
    const cache = new MemoryCache();
    await cache.put("https://g/m", json(1, 600, "movies"));
    let cfCalled = false;
    const cf = (async () => {
      cfCalled = true;
      return Response.json({ success: true });
    }) as unknown as typeof fetch;
    const result = await handlePurge("s", { tags: ["movies"] }, { secret: "s", zoneId: "z", token: "t", memory: cache }, cf);
    assert.equal(result.status, 200);
    assert.equal(cfCalled, true);
    assert.equal(cache.size, 0);
  });

  it("still refuses a wrong secret and bad tags before touching anything", async () => {
    const cache = new MemoryCache();
    await cache.put("https://g/m", json(1, 600, "movies"));
    assert.equal((await handlePurge("x", { tags: ["movies"] }, { secret: "s", memory: cache }, neverCalled)).status, 403);
    assert.equal((await handlePurge("s", { tags: [] }, { secret: "s", memory: cache }, neverCalled)).status, 400);
    assert.equal(cache.size, 1);
  });

  it("without memory nor Cloudflare it is still 'not configured' (unchanged on the Worker)", async () => {
    assert.equal((await handlePurge("s", { tags: ["movies"] }, { secret: "s" }, neverCalled)).status, 503);
  });
});
