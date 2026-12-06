/**
 * deploy/failover — the Worker that moves auroraflix.cloud between the Oracle
 * VM and the lumoflix Worker by adding/removing one Workers route.
 *
 *   npm test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decide, parseMode, probe, run, type Env } from "../deploy/failover/failover.ts";

const env: Env = {
  CF_API_TOKEN: "t",
  ZONE_ID: "z",
  ROUTE_PATTERN: "auroraflix.cloud/*",
  WORKER_SCRIPT: "lumoflix",
  HEALTH_URLS: "https://next.test/healthz, https://next.test/",
};

/** A fake Cloudflare API + VM: `health` decides probe answers per call. */
function world(opts: { route?: boolean; health: (url: string, n: number) => number | "throw" }) {
  let routes = opts.route ? [{ id: "r1", pattern: "auroraflix.cloud/*", script: "lumoflix" }] : [];
  const calls: string[] = [];
  let probes = 0;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url.startsWith("https://api.cloudflare.com/")) {
      calls.push(`${method} ${url.replace("https://api.cloudflare.com/client/v4/zones/z/workers/routes", "routes")}`);
      assert.equal(new Headers(init?.headers).get("authorization"), "Bearer t");
      if (method === "GET") return Response.json({ success: true, result: routes });
      if (method === "POST") {
        const body = JSON.parse(String(init?.body));
        routes.push({ id: "r2", ...body });
        return Response.json({ success: true, result: { id: "r2" } });
      }
      if (method === "DELETE") {
        routes = routes.filter((r) => !url.endsWith(`/${r.id}`));
        return Response.json({ success: true, result: null });
      }
    }
    const status = opts.health(url, probes++);
    if (status === "throw") throw new Error("connect failed");
    return new Response("x", { status });
  }) as typeof fetch;
  return { fetcher, calls, routes: () => routes, wait: async () => {} };
}

describe("decide", () => {
  it("auto: adds the route when 2+ of 3 rounds fail, never on a single blip", () => {
    assert.equal(decide({ mode: "auto", routeExists: false, rounds: [false, false, true] }), "add-route");
    assert.equal(decide({ mode: "auto", routeExists: false, rounds: [false, true, true] }), "none");
    assert.equal(decide({ mode: "auto", routeExists: false, rounds: [true, true, true] }), "none");
  });

  it("auto: removes the route only after 3 healthy rounds", () => {
    assert.equal(decide({ mode: "auto", routeExists: true, rounds: [true, true, true] }), "remove-route");
    assert.equal(decide({ mode: "auto", routeExists: true, rounds: [true, false, true] }), "none");
    assert.equal(decide({ mode: "auto", routeExists: true, rounds: [] }), "none");
  });

  it("pinned modes ignore health", () => {
    assert.equal(decide({ mode: "worker", routeExists: false, rounds: [] }), "add-route");
    assert.equal(decide({ mode: "worker", routeExists: true, rounds: [] }), "none");
    assert.equal(decide({ mode: "oracle", routeExists: true, rounds: [] }), "remove-route");
    assert.equal(decide({ mode: "oracle", routeExists: false, rounds: [] }), "none");
  });

  it("unknown MODE means auto", () => {
    assert.equal(parseMode(undefined), "auto");
    assert.equal(parseMode("WORKER"), "auto");
    assert.equal(parseMode("worker"), "worker");
  });
});

describe("probe", () => {
  it("only 200 counts as healthy; errors and timeouts are failures", async () => {
    const answer = (s: number) => (async () => new Response("", { status: s })) as unknown as typeof fetch;
    assert.equal((await probe("u", answer(200))).ok, true);
    assert.equal((await probe("u", answer(502))).ok, false);
    assert.equal((await probe("u", answer(307))).ok, false, "a redirect is not the site answering");
    const hang = ((_: unknown, init: RequestInit) =>
      new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason)))) as unknown as typeof fetch;
    const slow = await probe("u", hang, 20);
    assert.equal(slow.ok, false);
    assert.match(slow.detail, /Timeout|Abort/);
  });
});

describe("run", () => {
  it("Oracle healthy, no route: does nothing (Oracle keeps serving)", async () => {
    const w = world({ health: () => 200 });
    const { action, log } = await run(env, w);
    assert.equal(action, "none");
    assert.deepEqual(w.calls, ["GET routes"]);
    assert.match(log, /serving=oracle/);
  });

  it("Oracle down: adds the route to the lumoflix Worker", async () => {
    const w = world({ health: () => 530 });
    const { action, log } = await run(env, w);
    assert.equal(action, "add-route");
    assert.deepEqual(w.routes().map((r) => [r.pattern, r.script]), [["auroraflix.cloud/*", "lumoflix"]]);
    assert.match(log, /serving=worker/);
    assert.match(log, /problems=.*530/);
  });

  it("one URL failing (pages broken, healthz fine) also counts as down", async () => {
    const w = world({ health: (url) => (url.endsWith("/healthz") ? 200 : 500) });
    assert.equal((await run(env, w)).action, "add-route");
  });

  it("Oracle back after an outage: removes the route", async () => {
    const w = world({ route: true, health: () => 200 });
    assert.equal((await run(env, w)).action, "remove-route");
    assert.deepEqual(w.routes(), []);
    assert.deepEqual(w.calls, ["GET routes", "DELETE routes/r1"]);
  });

  it("Oracle flaky while on the Worker: stays on the Worker", async () => {
    const w = world({ route: true, health: (_u, n) => (n === 3 ? "throw" : 200) });
    assert.equal((await run(env, w)).action, "none");
    assert.equal(w.routes().length, 1);
  });

  it("MODE=worker pins the Worker without probing", async () => {
    let probed = false;
    const w = world({ health: () => ((probed = true), 200) });
    assert.equal((await run({ ...env, MODE: "worker" }, w)).action, "add-route");
    assert.equal(probed, false);
  });

  it("a Cloudflare API error surfaces (the cron run fails and shows in logs)", async () => {
    const fetcher = (async () => Response.json({ success: false, errors: [{ code: 10000, message: "Authentication error" }] }, { status: 403 })) as unknown as typeof fetch;
    await assert.rejects(run({ ...env, MODE: "oracle" }, { fetcher }), /Authentication error/);
  });
});
