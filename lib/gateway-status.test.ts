/**
 * lib/gateway-status — the admin badge's "Oracle or Render?" check.
 * fetch is faked; nothing leaves the machine.
 *
 *   npm test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gatewayStatus, probe } from "./gateway-status.ts";

const primary = "https://origin.example";
const fallback = "https://backup.example";

/** Answers per host: a status code, "down" or "hang". */
function fakeFetch(answers: { primary: number | "down" | "hang"; fallback: number | "down" | "hang" }) {
  const urls: string[] = [];
  const impl = (async (url: string, init: RequestInit = {}) => {
    urls.push(url);
    const answer = url.startsWith(primary) ? answers.primary : answers.fallback;
    if (answer === "down") throw new TypeError("fetch failed");
    if (answer === "hang") {
      return new Promise<Response>((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true }));
    }
    return new Response('{"status":"UP"}', { status: answer });
  }) as unknown as typeof fetch;
  return { urls, impl };
}

describe("gatewayStatus", () => {
  it("Oracle up → serving oracle, both probed at /health", async () => {
    const f = fakeFetch({ primary: 200, fallback: 200 });
    const status = await gatewayStatus({ primary, fallback, fetchImpl: f.impl });
    assert.equal(status.serving, "oracle");
    assert.equal(status.oracle.ok, true);
    assert.equal(status.render?.ok, true);
    assert.deepEqual(f.urls.sort(), [`${fallback}/health`, `${primary}/health`]);
  });

  it("Oracle down → serving render", async () => {
    const f = fakeFetch({ primary: "down", fallback: 200 });
    const status = await gatewayStatus({ primary, fallback, fetchImpl: f.impl });
    assert.equal(status.serving, "render");
    assert.equal(status.oracle.error, "unreachable");
  });

  it("Oracle answering with a tunnel error → serving render", async () => {
    const f = fakeFetch({ primary: 530, fallback: 200 });
    const status = await gatewayStatus({ primary, fallback, fetchImpl: f.impl });
    assert.equal(status.serving, "render");
    assert.equal(status.oracle.status, 530);
  });

  it("both down → none", async () => {
    const f = fakeFetch({ primary: 502, fallback: "down" });
    assert.equal((await gatewayStatus({ primary, fallback, fetchImpl: f.impl })).serving, "none");
  });

  it("no backup configured → only Oracle probed", async () => {
    const f = fakeFetch({ primary: 200, fallback: 200 });
    const status = await gatewayStatus({ primary, fallback: "", fetchImpl: f.impl });
    assert.equal(status.render, null);
    assert.equal(f.urls.length, 1);
  });
});

describe("probe", () => {
  it("reports a timeout", async () => {
    const f = fakeFetch({ primary: "hang", fallback: 200 });
    const result = await probe(primary, f.impl, 30);
    assert.equal(result.ok, false);
    assert.equal(result.error, "timeout");
  });
});
