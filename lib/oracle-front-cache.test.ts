/**
 * deploy/oracle/front.mjs for real, in front of three fake Next copies:
 * load balancing, the page-cache language key and headers, the purge fan-out
 * and the purge of all cached pages on start.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

type Seen = { copy: number; method: string; url: string; headers: http.IncomingHttpHeaders; body: string };
const seen: Seen[] = [];
const copies: http.Server[] = [];
let front: ChildProcess;
let frontPort = 0;

function fakeNext(copy: number): Promise<http.Server> {
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      seen.push({ copy, method: req.method ?? "", url: req.url ?? "", headers: req.headers, body });
      if (req.url === "/robots.txt") return res.writeHead(200, { "content-type": "text/plain" }).end("ok");
      if (req.url === "/api/internal/purge-cache") return res.writeHead(200, { "content-type": "application/json" }).end('{"purged":[]}');
      if (req.url?.startsWith("/set-cookie")) return res.writeHead(200, { "content-type": "text/html", "set-cookie": "a=1" }).end("<p>x</p>");
      if (req.url?.startsWith("/missing")) return res.writeHead(404, { "content-type": "text/html" }).end("no");
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-cache, no-store" }).end(`<p>copy ${copy}</p>`);
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = http.createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address() as AddressInfo;
      s.close(() => resolve(port));
    });
  });
}

function get(path: string, headers: Record<string, string> = {}, method = "GET", body?: string) {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }>((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: frontPort, path, method, headers }, (res) => {
      let text = "";
      res.on("data", (c) => (text += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: text }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

const until = async (check: () => boolean, ms = 8000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("timed out");
};

before(async () => {
  for (let i = 0; i < 3; i++) copies.push(await fakeNext(i));
  frontPort = await freePort();
  const ports = copies.map((s) => (s.address() as AddressInfo).port).join(",");
  front = spawn(process.execPath, [fileURLToPath(new URL("../deploy/oracle/front.mjs", import.meta.url))], {
    env: { ...process.env, PORT: String(frontPort), NEXT_PORTS: ports, INTERNAL_SERVICE_SECRET: "test-secret" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let out = "";
  front.stdout?.on("data", (c) => (out += c));
  front.stderr?.on("data", (c) => (out += c));
  await until(() => out.includes("[front] :"));
});

after(() => {
  front?.kill();
  for (const s of copies) s.close();
});

describe("front.mjs", () => {
  it("purges every cached page (html) once it starts, with the secret", async () => {
    await until(() => seen.some((s) => s.url === "/api/internal/purge-cache"));
    const purge = seen.find((s) => s.url === "/api/internal/purge-cache")!;
    assert.equal(purge.copy, 0);
    assert.equal(purge.headers["x-internal-api-key"], "test-secret");
    assert.deepEqual(JSON.parse(purge.body), { tags: ["html"] });
  });

  it("spreads requests over the copies", async () => {
    seen.length = 0;
    for (let i = 0; i < 6; i++) await get(`/dmca?i=${i}`);
    assert.deepEqual(new Set(seen.map((s) => s.copy)), new Set([0, 1, 2]));
  });

  it("a keyed signed-out page: __lc out, language in, Cloudflare may keep it with tags", async () => {
    seen.length = 0;
    const r = await get("/movies/Dracula-1246049?__lc=bg&ref=x", { "x-aurora-locale": "en" });
    const s = seen.at(-1)!;
    assert.equal(s.url, "/movies/Dracula-1246049?ref=x");
    assert.equal(s.headers["x-aurora-locale"], "bg");
    assert.equal(r.headers["cloudflare-cdn-cache-control"], "public, s-maxage=3600");
    assert.equal(r.headers["cache-tag"], "m:1246049,movies-all,html");
    assert.equal(r.headers["cache-control"], "private, no-cache, no-store", "browsers still never keep it");
  });

  it("keyed but personal, a 404 or a Set-Cookie page: no-store", async () => {
    for (const [path, headers] of [
      ["/movies/x-1?__lc=en", { cookie: "__client_uat=1765000000" }],
      ["/movies/x-1?__lc=en", { rsc: "1" }],
      ["/missing?__lc=en", {}],
      ["/set-cookie?__lc=en", {}],
    ] as const) {
      const r = await get(path, headers);
      assert.equal(r.headers["cloudflare-cdn-cache-control"], "no-store", path);
      assert.equal(r.headers["cache-tag"], undefined, path);
    }
  });

  it("without the key nothing is added, and a visitor's own X-Aurora-Locale never gets through", async () => {
    seen.length = 0;
    const r = await get("/movies", { "x-aurora-locale": "en" });
    assert.equal(r.headers["cloudflare-cdn-cache-control"], undefined);
    assert.equal(seen.at(-1)!.headers["x-aurora-locale"], undefined);
  });

  it("a catalog purge reaches every copy; only the first purges Cloudflare", async () => {
    seen.length = 0;
    const r = await get("/api/internal/purge-cache", { "content-type": "application/json", "x-internal-api-key": "k", "x-aurora-memory-only": "1" }, "POST", '{"tags":["m:1"]}');
    assert.equal(r.status, 200);
    const purges = seen.filter((s) => s.url === "/api/internal/purge-cache");
    assert.equal(purges.length, 3);
    assert.equal(purges.find((s) => s.copy === 0)!.headers["x-aurora-memory-only"], undefined, "a caller can't skip Cloudflare");
    for (const p of purges.filter((s) => s.copy !== 0)) {
      assert.equal(p.headers["x-aurora-memory-only"], "1");
      assert.equal(p.body, '{"tags":["m:1"]}');
    }
  });

  it("healthz needs every copy", async () => {
    const r = await get("/healthz");
    assert.equal(r.status, 200);
    assert.equal(r.body, "ok 3");
  });
});
