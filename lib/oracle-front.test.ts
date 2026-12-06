/**
 * deploy/oracle — the Node server's front (front.mjs) in front of a fake
 * Next.js: passes requests through untouched, applies the same per-IP limits
 * as the Worker, answers /healthz from Next's health. Also the memory limiter.
 *
 *   npm test
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { RULES, createMemoryLimiter } from "./rate-limit.ts";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("createMemoryLimiter", () => {
  it("allows rule.limit per window per key, then refuses until the window passes", async () => {
    let now = 0;
    const limiter = createMemoryLimiter({ limit: 2, period: 10 }, () => now);
    assert.equal((await limiter.limit({ key: "a" })).success, true);
    assert.equal((await limiter.limit({ key: "a" })).success, true);
    assert.equal((await limiter.limit({ key: "a" })).success, false);
    assert.equal((await limiter.limit({ key: "b" })).success, true, "another key has its own window");
    now = 10_000;
    assert.equal((await limiter.limit({ key: "a" })).success, true, "a new window");
  });

  it("forgets old windows", async () => {
    let now = 0;
    const limiter = createMemoryLimiter({ limit: 1, period: 10 }, () => now);
    for (let i = 0; i < 50; i++) await limiter.limit({ key: `ip${i}` });
    assert.equal(limiter.size(), 50);
    now = 60_000;
    await limiter.limit({ key: "fresh" });
    assert.equal(limiter.size(), 1);
  });
});

describe("front.mjs", () => {
  let fakeNext: http.Server;
  let front: ChildProcess;
  let base = "";
  let nextHealthy = true;
  const seen: { method?: string; url?: string; host?: string; body: string }[] = [];

  before(async () => {
    fakeNext = http.createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        seen.push({ method: req.method, url: req.url, host: req.headers.host, body });
        if (req.url === "/robots.txt" && !nextHealthy) return void res.writeHead(500).end();
        res.writeHead(200, { "Content-Type": "text/plain", "X-From": "next", "Set-Cookie": ["a=1", "b=2"] }).end(`next:${req.method}:${req.url}`);
      });
    });
    await new Promise<void>((resolve) => fakeNext.listen(0, "127.0.0.1", resolve));
    const nextPort = (fakeNext.address() as AddressInfo).port;
    // A free port for the front: bind one, note it, let it go.
    const probe = http.createServer();
    await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
    const frontPort = (probe.address() as AddressInfo).port;
    await new Promise<void>((resolve) => probe.close(() => resolve()));
    front = spawn(process.execPath, [fileURLToPath(new URL("../deploy/oracle/front.mjs", import.meta.url))], {
      env: { ...process.env, PORT: String(frontPort), NEXT_PORT: String(nextPort) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    await new Promise<void>((resolve, reject) => {
      front.stdout?.on("data", (d) => String(d).includes("[front]") && resolve());
      let stderr = "";
      front.stderr?.on("data", (d) => (stderr += d));
      front.on("exit", (code) => reject(new Error(`front exited ${code}: ${stderr}`)));
      setTimeout(() => reject(new Error("front did not start")), 10_000);
    });
    base = `http://127.0.0.1:${frontPort}`;
  });

  after(() => {
    front?.kill();
    fakeNext?.close();
  });

  it("passes pages through with method, path, query, host, body and all headers", async () => {
    const res = await fetch(`${base}/movies?page=2`, { headers: { Host: "auroraflix.cloud" } });
    assert.equal(res.status, 200);
    assert.equal(await res.text(), "next:GET:/movies?page=2");
    assert.equal(res.headers.get("x-from"), "next");
    assert.deepEqual(res.headers.getSetCookie(), ["a=1", "b=2"]);
    const post = await fetch(`${base}/api/comments`, { method: "POST", body: '{"x":1}', headers: { "cf-connecting-ip": "5.5.5.5" } });
    assert.equal(await post.text(), "next:POST:/api/comments");
    assert.equal(seen.at(-1)?.body, '{"x":1}');
  });

  it("limits /api/* per IP like the Worker, with the same 429", async () => {
    const hit = () => fetch(`${base}/api/contact`, { method: "POST", body: "{}", headers: { "cf-connecting-ip": "9.9.9.9" } });
    for (let i = 0; i < RULES.expensive.limit; i++) assert.equal((await hit()).status, 200, `call ${i + 1}`);
    const limited = await hit();
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get("x-rate-limited"), "1");
    assert.equal(limited.headers.get("retry-after"), "60");
    assert.deepEqual(await limited.json(), { error: "rate_limited", retryAfter: 60 });
    // Another visitor and the pages are unaffected.
    assert.equal((await fetch(`${base}/api/contact`, { method: "POST", body: "{}", headers: { "cf-connecting-ip": "8.8.8.8" } })).status, 200);
    assert.equal((await fetch(`${base}/`, { headers: { "cf-connecting-ip": "9.9.9.9" } })).status, 200);
  });

  it("never limits the services' purge calls", async () => {
    for (let i = 0; i < RULES.expensive.limit + 5; i++) {
      const res = await fetch(`${base}/api/internal/purge-cache`, { method: "POST", body: "{}", headers: { "cf-connecting-ip": "7.7.7.7" } });
      assert.equal(res.status, 200);
    }
  });

  it("/healthz follows Next's health", async () => {
    nextHealthy = true;
    assert.equal((await fetch(`${base}/healthz`)).status, 200);
    nextHealthy = false;
    assert.equal((await fetch(`${base}/healthz`)).status, 503);
    nextHealthy = true;
  });
});

describe("deploy/oracle wiring", () => {
  it("the image builds standalone with the Node runtime flag and ships the front", () => {
    const docker = read("deploy/oracle/Dockerfile");
    assert.match(docker, /NEXT_PRIVATE_STANDALONE=true/);
    assert.match(docker, /NEXT_PUBLIC_AURORA_RUNTIME=node/);
    assert.match(docker, /AURORA_MEMORY_CACHE=1/);
    assert.match(docker, /COPY --from=build \/app\/lib\/rate-limit\.ts/);
    assert.match(docker, /deploy\/oracle\/start\.sh/);
  });

  it("instrumentation only loads Sentry's Node SDK behind the build-time flags", () => {
    const src = read("instrumentation.ts");
    assert.match(src, /NEXT_PUBLIC_AURORA_RUNTIME === "node"/);
    assert.match(src, /NODE_ENV !== "development"/);
    assert.doesNotMatch(src, /^import .*@sentry\/nextjs/m);
  });
});
