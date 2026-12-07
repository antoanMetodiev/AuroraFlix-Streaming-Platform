/**
 * The front of the site on the Oracle VM: what worker.ts does on Cloudflare,
 * for the Node server. Listens on PORT (3000, the tunnel points here) and passes
 * every request to the Next.js standalone servers on 127.0.0.1:NEXT_PORTS
 * (start.sh runs several, "3001,3002,3003": one Node process renders on about
 * one core, so more copies = more pages a second).
 *
 *  - Requests go to the copies in turn; a copy that refuses the connection is
 *    skipped for a GET/HEAD (the next one answers).
 *  - /api/* gets the same per-IP limits as the Worker (lib/rate-limit.ts), with
 *    memory counters instead of Cloudflare bindings; a limited call gets the
 *    same 429 + X-Rate-Limited the site's RateLimitToast reads.
 *  - Page cache (lib/html-cache.ts): `__lc` comes out of the URL and becomes
 *    X-Aurora-Locale; a shareable page gets Cloudflare-CDN-Cache-Control and
 *    Cache-Tag, so Cloudflare keeps it. On start, every cached page is purged
 *    (`html`): they name the previous build's JS files.
 *  - POST /api/internal/purge-cache reaches every copy (each keeps its own
 *    memory cache); only the first one also purges at Cloudflare.
 *  - GET /healthz answers 200 only when every copy answers: the deploy's
 *    rollback check and the failover Worker's health check use it.
 *
 * Plain Node (no Next, no bundler): run with `node front.mjs`; Node strips the
 * types from the lib/*.ts files on import.
 */
import http from "node:http";
import { checkRateLimit, memoryLimiterEnv } from "../../lib/rate-limit.ts";
import { HTML_TAG, LOCALE_HEADER, NO_CDN_CACHE, cacheHeaders, htmlCachePlan, isStorableHtml, takeLocaleParam } from "../../lib/html-cache.ts";

const PORT = Number(process.env.PORT ?? 3000);
const NEXT_PORTS = (process.env.NEXT_PORTS ?? process.env.NEXT_PORT ?? "3001")
  .split(",")
  .map((p) => Number(p.trim()))
  .filter((p) => p > 0);
const NEXT_HOST = process.env.NEXT_HOST ?? "127.0.0.1";
const PURGE_PATH = "/api/internal/purge-cache";
/** Set by the front only: "purge your memory, not Cloudflare" (app/api/internal/purge-cache). */
const MEMORY_ONLY_HEADER = "x-aurora-memory-only";

const agent = new http.Agent({ keepAlive: true, maxSockets: 256 });
const limits = memoryLimiterEnv();
let turn = 0;

/** Answers from one copy for GET path within ms, or throws. */
function probe(port, path, ms = 3000) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: NEXT_HOST, port, path, agent, timeout: ms }, (res) => {
      res.resume();
      if (res.statusCode && res.statusCode < 500) resolve(res.statusCode);
      else reject(new Error(`status ${res.statusCode}`));
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
  });
}

/** One whole request to one copy, body in memory (small internal calls only). */
function call(port, method, path, headers, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: NEXT_HOST, port, method, path, headers, agent, timeout: 20_000 }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode ?? 502, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    req.end(body);
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > 1_000_000) req.destroy(new Error("body too large"));
      else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function limited(req) {
  if (!req.url?.startsWith("/api/")) return null;
  const headers = {};
  const ip = req.headers["cf-connecting-ip"];
  if (typeof ip === "string") headers["cf-connecting-ip"] = ip;
  return checkRateLimit(new Request(`http://site${req.url}`, { method: req.method, headers }), limits);
}

async function sendWebResponse(res, response) {
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

/** The purge reaches every copy's memory; Cloudflare is purged once (by the first). */
async function purgeEverywhere(req, res) {
  const body = await readBody(req);
  const headers = { ...req.headers, "content-length": String(body.length) };
  delete headers[MEMORY_ONLY_HEADER];
  const first = await call(NEXT_PORTS[0], "POST", PURGE_PATH, headers, body);
  if (first.status === 200) {
    await Promise.allSettled(
      NEXT_PORTS.slice(1).map((port) => call(port, "POST", PURGE_PATH, { ...headers, [MEMORY_ONLY_HEADER]: "1" }, body))
    );
  }
  res.writeHead(first.status, { "content-type": first.headers["content-type"] ?? "application/json", "cache-control": "no-store" });
  res.end(first.body);
}

/** Every cached page goes at start: it names the JS files of the build before. */
async function purgePagesOnStart() {
  const secret = process.env.INTERNAL_SERVICE_SECRET;
  if (!secret || process.env.HTML_PURGE_ON_START === "0") return;
  for (let attempt = 1; attempt <= 30; attempt++) {
    try {
      await Promise.all(NEXT_PORTS.map((port) => probe(port, "/robots.txt")));
      const body = Buffer.from(JSON.stringify({ tags: [HTML_TAG] }));
      const r = await call(NEXT_PORTS[0], "POST", PURGE_PATH, { "content-type": "application/json", "x-internal-api-key": secret, "content-length": String(body.length) }, body);
      if (r.status === 200) {
        if (JSON.parse(r.body.toString() || "{}").cloudflare === false) {
          return console.error("[front] html purge did NOT reach Cloudflare (CF_CACHE_PURGE_TOKEN missing): cached pages keep the old build up to 1 h");
        }
        return console.log("[front] cached pages purged at Cloudflare (html)");
      }
      console.warn(`[front] html purge: status ${r.status} ${r.body.toString().slice(0, 200)}`);
    } catch {
      // Next is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 2000 * Math.min(attempt, 15)));
  }
  console.error("[front] html purge gave up: cached pages keep the old build until they expire (1 h)");
}

/** Passes the request to a copy; a refused connection on a GET/HEAD tries the next copy. */
function forward(req, res, path, plan, keyed, tries = NEXT_PORTS.length) {
  const port = NEXT_PORTS[turn++ % NEXT_PORTS.length];
  const upstream = http.request({ host: NEXT_HOST, port, method: req.method, path, headers: req.headers, agent }, (upRes) => {
    const raw = [...upRes.rawHeaders];
    if (keyed) {
      const extra = plan && isStorableHtml(upRes.statusCode, (n) => upRes.headers[n]) ? cacheHeaders(plan) : NO_CDN_CACHE;
      for (const [name, value] of Object.entries(extra)) raw.push(name, value);
    }
    res.writeHead(upRes.statusCode ?? 502, upRes.statusMessage, raw);
    upRes.pipe(res);
  });
  upstream.on("error", (error) => {
    const retry = !res.headersSent && tries > 1 && (req.method === "GET" || req.method === "HEAD") && /ECONNREFUSED|ECONNRESET/.test(error.message);
    if (retry) return forward(req, res, path, plan, keyed, tries - 1);
    console.error(`[front] upstream :${port} ${req.method} ${path}: ${error.message}`);
    if (!res.headersSent) res.writeHead(502, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
    res.end("Bad gateway");
  });
  req.on("aborted", () => upstream.destroy());
  if (req.method === "GET" || req.method === "HEAD") upstream.end();
  else req.pipe(upstream);
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.url === "/healthz" && (req.method === "GET" || req.method === "HEAD")) {
      try {
        await Promise.all(NEXT_PORTS.map((port) => probe(port, "/robots.txt")));
        res.writeHead(200, { "Content-Type": "text/plain", "Cache-Control": "no-store" }).end(`ok ${NEXT_PORTS.length}`);
      } catch (error) {
        res.writeHead(503, { "Content-Type": "text/plain", "Cache-Control": "no-store" }).end(`next: ${error.message}`);
      }
      return;
    }

    const blocked = await limited(req);
    if (blocked) return sendWebResponse(res, blocked);

    // Only the front sets these two.
    delete req.headers[LOCALE_HEADER];
    delete req.headers[MEMORY_ONLY_HEADER];

    if (req.method === "POST" && req.url === PURGE_PATH) return await purgeEverywhere(req, res);

    const { path, locale } = takeLocaleParam(req.url ?? "/");
    const keyed = path !== req.url;
    if (locale) req.headers[LOCALE_HEADER] = locale;
    const plan = htmlCachePlan({ method: req.method, path, locale, header: (n) => req.headers[n] });
    forward(req, res, path, plan, keyed);
  } catch (error) {
    console.error(`[front] ${req.method} ${req.url}: ${error.message}`);
    if (!res.headersSent) res.writeHead(500, { "Content-Type": "text/plain" });
    res.end("Internal error");
  }
});

server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;
server.listen(PORT, "0.0.0.0", () => {
  console.log(`[front] :${PORT} -> next ${NEXT_HOST}:${NEXT_PORTS.join(",")}`);
  void purgePagesOnStart();
});
