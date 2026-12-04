/**
 * lib/served-by — the per-request "who answered" ledger behind the admin badge.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { backendPath, parseServedBy, recordServed, runWithLedger, servedByHeader } from "./served-by.ts";

describe("runWithLedger / recordServed", () => {
  it("collects what the request's backend calls recorded, across awaits", async () => {
    const { result, entries } = await runWithLedger(async () => {
      recordServed("cache", "https://origin.example/get-trending-movies?lang=bg");
      await new Promise((r) => setTimeout(r, 5));
      recordServed("oracle", "https://origin.example/get-movie-details?movieId=1");
      return "page";
    });
    assert.equal(result, "page");
    assert.deepEqual(entries, [
      { via: "cache", path: "/get-trending-movies" },
      { via: "oracle", path: "/get-movie-details" },
    ]);
  });

  it("keeps two requests apart", async () => {
    const [a, b] = await Promise.all([
      runWithLedger(async () => {
        await new Promise((r) => setTimeout(r, 10));
        recordServed("render", "https://x/a");
      }),
      runWithLedger(async () => recordServed("oracle", "https://x/b")),
    ]);
    assert.deepEqual(a.entries, [{ via: "render", path: "/a" }]);
    assert.deepEqual(b.entries, [{ via: "oracle", path: "/b" }]);
  });

  it("does nothing outside a ledger and caps a long page", async () => {
    recordServed("oracle", "https://x/outside");
    const { entries } = await runWithLedger(async () => {
      for (let i = 0; i < 50; i++) recordServed("oracle", `https://x/${i}`);
    });
    assert.equal(entries.length, 20);
  });
});

describe("servedByHeader / parseServedBy", () => {
  it("round-trips through the header and a performance description", () => {
    const entries = [
      { via: "oracle" as const, path: "/get-series-details" },
      { via: "cache" as const, path: "/actor/nm1,x" },
      { via: "render" as const, path: "/get-subtitles/1/2/3" },
    ];
    const header = servedByHeader(entries);
    assert.ok(header?.startsWith('gw;desc="'));
    assert.deepEqual(parseServedBy(header), entries);
    // PerformanceServerTiming.description is the bare desc.
    const desc = /desc="([^"]*)"/.exec(header ?? "")?.[1];
    assert.deepEqual(parseServedBy(desc), entries);
  });

  it("finds gw among other Server-Timing entries and ignores junk", () => {
    assert.deepEqual(parseServedBy('cfCacheStatus;desc="HIT", gw;desc="oracle:%2Fx"'), [{ via: "oracle", path: "/x" }]);
    assert.deepEqual(parseServedBy("nonsense"), []);
    assert.deepEqual(parseServedBy(null), []);
    assert.equal(servedByHeader([]), null);
  });

  it("strips host and query", () => {
    assert.equal(backendPath("https://origin.auroraflix.cloud/get-movie-details?movieId=5"), "/get-movie-details");
    assert.equal(backendPath("/relative?x=1"), "/relative");
  });
});

describe("two copies of the module", () => {
  it("share one ledger (worker.ts and the Next bundle load it separately)", async () => {
    const copy = (await import(`./served-by.ts?copy=${Date.now()}`)) as typeof import("./served-by.ts");
    const { entries } = await runWithLedger(async () => copy.recordServed("oracle", "https://x/from-the-other-copy"));
    assert.deepEqual(entries, [{ via: "oracle", path: "/from-the-other-copy" }]);
  });
});
