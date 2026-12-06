/**
 * lib/gateway-fetch — Oracle first, Render on failure. fetch is faked;
 * nothing leaves the machine.
 *
 *   npm test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gatewayFetch, shouldFallBack, withInternalKey } from "./gateway-fetch.ts";

const primary = "https://origin.example";
const fallback = "https://backup.example";

type Step = number | "network-error" | "hang";
type Call = { url: string; init: RequestInit };

/** A fake fetch that answers each call with the next step. */
function fakeFetch(...steps: Step[]) {
  const calls: Call[] = [];
  const impl = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    const step = steps[calls.length - 1] ?? 200;
    if (step === "network-error") throw new TypeError("fetch failed");
    if (step === "hang") {
      return new Promise<Response>((_, reject) => {
        const signal = init.signal;
        if (!signal) return;
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      });
    }
    return new Response(JSON.stringify({ from: url.startsWith(fallback) ? "fallback" : "primary" }), { status: step });
  }) as unknown as typeof fetch;
  return { calls, impl };
}

const opts = (impl: typeof fetch, timeoutMs = 1_000) => ({ primary, fallback, fetchImpl: impl, timeoutMs });

describe("gatewayFetch", () => {
  it("uses only the primary when it answers", async () => {
    const f = fakeFetch(200);
    const res = await gatewayFetch(`${primary}/discover-movies?page=0`, {}, opts(f.impl));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { from: "primary" });
    assert.equal(f.calls.length, 1);
  });

  it("keeps the path and query when falling back", async () => {
    const f = fakeFetch("network-error", 200);
    const res = await gatewayFetch(`${primary}/get-series-details?id=1&lang=bg`, {}, opts(f.impl));
    assert.deepEqual(await res.json(), { from: "fallback" });
    assert.equal(f.calls[1].url, `${fallback}/get-series-details?id=1&lang=bg`);
  });

  it("falls back on a network error for every method, with the same body and headers", async () => {
    for (const method of ["GET", "POST", "PUT", "DELETE"]) {
      const f = fakeFetch("network-error", 201);
      const init = { method, headers: { "X-Clerk-User-Id": "u1" }, body: method === "GET" ? undefined : '{"a":1}' };
      const res = await gatewayFetch(`${primary}/watchlist`, init, opts(f.impl));
      assert.equal(res.status, 201, method);
      assert.equal(f.calls.length, 2, method);
      assert.equal(f.calls[1].init.method, method);
      assert.equal(f.calls[1].init.body, init.body);
      assert.deepEqual(f.calls[1].init.headers, init.headers);
    }
  });

  it("falls back on Cloudflare origin errors (tunnel down) for writes too", async () => {
    for (const status of [520, 522, 524, 530]) {
      const f = fakeFetch(status, 200);
      const res = await gatewayFetch(`${primary}/comments`, { method: "POST", body: "{}" }, opts(f.impl));
      assert.equal(res.status, 200, String(status));
      assert.equal(f.calls.length, 2);
    }
  });

  it("falls back on 502/503/504 for reads only", async () => {
    for (const status of [502, 503, 504]) {
      const read = fakeFetch(status, 200);
      assert.equal((await gatewayFetch(`${primary}/get-trending-movies`, {}, opts(read.impl))).status, 200);
      assert.equal(read.calls.length, 2);

      const write = fakeFetch(status, 200);
      assert.equal((await gatewayFetch(`${primary}/search-movies`, { method: "POST" }, opts(write.impl))).status, status);
      assert.equal(write.calls.length, 1, "a write that may have been applied is never repeated");
    }
  });

  it("returns real answers (4xx, 500) without falling back", async () => {
    for (const status of [400, 401, 404, 500]) {
      const f = fakeFetch(status);
      assert.equal((await gatewayFetch(`${primary}/watchlist`, {}, opts(f.impl))).status, status);
      assert.equal(f.calls.length, 1);
    }
  });

  it("falls back when a read hangs past the primary timeout", async () => {
    const f = fakeFetch("hang", 200);
    const started = Date.now();
    const res = await gatewayFetch(`${primary}/discover-series`, {}, opts(f.impl, 50));
    assert.deepEqual(await res.json(), { from: "fallback" });
    assert.ok(Date.now() - started < 1_000);
  });

  it("never puts its own timeout on writes", async () => {
    const f = fakeFetch(200);
    await gatewayFetch(`${primary}/playlists`, { method: "POST" }, opts(f.impl));
    assert.equal(f.calls[0].init.signal, undefined);
  });

  it("does not start a second request when the caller's own signal aborted", async () => {
    const f = fakeFetch("hang", 200);
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 20);
    await assert.rejects(gatewayFetch(`${primary}/x`, { signal: controller.signal }, opts(f.impl, 5_000)));
    assert.equal(f.calls.length, 1);
  });

  it("passes other URLs straight through", async () => {
    const f = fakeFetch("network-error");
    await assert.rejects(gatewayFetch("https://lumo-movies-svc.onrender.com/x", {}, opts(f.impl)));
    assert.equal(f.calls.length, 1);
  });

  it("has no fallback when none is configured (local dev)", async () => {
    const f = fakeFetch("network-error");
    await assert.rejects(gatewayFetch(`${primary}/x`, {}, { primary, fallback: "", fetchImpl: f.impl }));
    assert.equal(f.calls.length, 1);
  });

  it("returns the backup's error when both are down", async () => {
    const f = fakeFetch(530, 503);
    assert.equal((await gatewayFetch(`${primary}/x`, {}, opts(f.impl))).status, 503);
  });
});

describe("gatewayFetch onServed", () => {
  it("says oracle when the primary answered", async () => {
    const f = fakeFetch(200);
    let served = "";
    await gatewayFetch(`${primary}/x`, {}, { ...opts(f.impl), onServed: (g) => (served = g) });
    assert.equal(served, "oracle");
  });

  it("says render after a fallback", async () => {
    const f = fakeFetch(530, 200);
    let served = "";
    await gatewayFetch(`${primary}/x`, {}, { ...opts(f.impl), onServed: (g) => (served = g) });
    assert.equal(served, "render");
  });
});

describe("shouldFallBack", () => {
  it("knows reads from writes", () => {
    assert.equal(shouldFallBack("GET", 502), true);
    assert.equal(shouldFallBack("HEAD", 504), true);
    assert.equal(shouldFallBack("POST", 502), false);
    assert.equal(shouldFallBack("DELETE", 530), true);
    assert.equal(shouldFallBack("GET", 500), false);
    assert.equal(shouldFallBack("GET", 200), false);
  });
});

describe("gatewayFetch internal key (skips the gateway's per-IP limit)", () => {
  const keyOf = (init: RequestInit) => new Headers(init.headers).get("X-Internal-Api-Key");

  it("sends the key to the primary and to the backup", async () => {
    const f = fakeFetch("network-error", 200);
    await gatewayFetch(`${primary}/likes`, { method: "POST", headers: { "Content-Type": "application/json" } }, { ...opts(f.impl), internalKey: "k1" });
    assert.equal(f.calls.length, 2);
    for (const call of f.calls) {
      assert.equal(keyOf(call.init), "k1");
      assert.equal(new Headers(call.init.headers).get("Content-Type"), "application/json");
    }
  });

  it("keeps a key the caller set itself", async () => {
    const f = fakeFetch(200);
    await gatewayFetch(`${primary}/admin`, { headers: { "X-Internal-Api-Key": "own" } }, { ...opts(f.impl), internalKey: "k1" });
    assert.equal(keyOf(f.calls[0].init), "own");
  });

  it("never sends it to other hosts", async () => {
    const f = fakeFetch(200);
    await gatewayFetch("https://elsewhere.example/x", {}, { ...opts(f.impl), internalKey: "k1" });
    assert.equal(keyOf(f.calls[0].init), null);
  });

  it("sends nothing without a key (browser, local dev)", async () => {
    const f = fakeFetch(200);
    await gatewayFetch(`${primary}/x`, {}, { ...opts(f.impl), internalKey: undefined });
    assert.equal(keyOf(f.calls[0].init), null);
    assert.deepEqual(withInternalKey({ method: "GET" }, ""), { method: "GET" });
  });
});
