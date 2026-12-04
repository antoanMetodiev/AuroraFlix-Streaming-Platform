/**
 * lib/service-urls — direct service calls go to Oracle first, Render on
 * failure. fetch is faked; nothing leaves the machine.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SERVICES, servicePairFor, serviceFetch } from "./service-urls.ts";

const services = {
  taker: { primary: "https://taker-origin.example", fallback: "https://taker.onrender.example" },
  user: { primary: "https://user-origin.example", fallback: "https://user.onrender.example" },
};

function fakeFetch(...statuses: (number | "network-error")[]) {
  const urls: string[] = [];
  const impl = (async (url: string) => {
    urls.push(url);
    const step = statuses[urls.length - 1] ?? 200;
    if (step === "network-error") throw new TypeError("fetch failed");
    return new Response("{}", { status: step });
  }) as unknown as typeof fetch;
  return { urls, impl };
}

describe("SERVICES", () => {
  it("puts every service on Oracle first with its Render copy as the backup", () => {
    for (const [name, p] of Object.entries(SERVICES)) {
      assert.match(p.primary, /^https:\/\/[a-z-]+-origin\.auroraflix\.cloud$/, name);
      assert.match(p.fallback, /^https:\/\/lumo-[a-z-]+\.onrender\.com$/, name);
    }
  });
});

describe("servicePairFor", () => {
  it("finds the pair by the primary base, not by a prefix of another host", () => {
    assert.equal(servicePairFor("https://user-origin.example/admin/users", services), services.user);
    assert.equal(servicePairFor("https://user-origin.example.evil/x", services), undefined);
    assert.equal(servicePairFor("https://elsewhere.example/x", services), undefined);
  });
});

describe("serviceFetch", () => {
  it("reads from Oracle when it answers", async () => {
    const f = fakeFetch(200);
    const res = await serviceFetch("https://taker-origin.example/get-subtitles/1", {}, { services, fetchImpl: f.impl });
    assert.equal(res.status, 200);
    assert.deepEqual(f.urls, ["https://taker-origin.example/get-subtitles/1"]);
  });

  it("falls back to the Render copy with the same path when Oracle is down", async () => {
    const f = fakeFetch(530, 200);
    await serviceFetch("https://taker-origin.example/get-subtitles/1/2/3", {}, { services, fetchImpl: f.impl });
    assert.deepEqual(f.urls, ["https://taker-origin.example/get-subtitles/1/2/3", "https://taker.onrender.example/get-subtitles/1/2/3"]);
  });

  it("never repeats an admin write that reached Oracle", async () => {
    const f = fakeFetch(503, 200);
    const res = await serviceFetch("https://user-origin.example/admin/x", { method: "POST" }, { services, fetchImpl: f.impl });
    assert.equal(res.status, 503);
    assert.equal(f.urls.length, 1);
  });

  it("passes unknown URLs straight through", async () => {
    const f = fakeFetch("network-error");
    await assert.rejects(serviceFetch("https://elsewhere.example/x", {}, { services, fetchImpl: f.impl }));
    assert.equal(f.urls.length, 1);
  });
});
