/**
 * The front of the site on the Oracle VM: what worker.ts does on Cloudflare,
 * for the Node server. Listens on PORT (3000, the tunnel points here) and passes
 * every request to the Next.js standalone server on 127.0.0.1:NEXT_PORT (3001).
 *
 *  - /api/* gets the same per-IP limits as the Worker (lib/rate-limit.ts), with
 *    memory counters instead of Cloudflare bindings; a limited call gets the
 *    same 429 + X-Rate-Limited the site's RateLimitToast reads.
 *  - GET /healthz answers 200 only when Next itself answers: the deploy's
 *    rollback check and the failover Worker's health check use it.
 *
 * Plain Node (no Next, no bundler): run with `node front.mjs`; Node strips the
 * types from lib/rate-limit.ts on import.
 */
import http from "node:http";
import { checkRateLimit, memoryLimiterEnv } from "../../lib/rate-limit.ts";

const PORT = Number(process.env.PORT ?? 3000);
const NEXT_PORT = Number(process.env.NEXT_PORT ?? 3001);
const NEXT_HOST = "127.0.0.1";

const agent = new http.Agent({ keepAlive: true, maxSockets: 256 });
const limits = memoryLimiterEnv();

/** Answers from Next for GET path within ms, or throws. */
function probe(path, ms = 3000) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: NEXT_HOST, port: NEXT_PORT, path, agent, timeout: ms }, (res) => {
      res.resume();
      if (res.statusCode && res.statusCode < 500) resolve(res.statusCode);
      else reject(new Error(`status ${res.statusCode}`));
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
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

const server = http.createServer(async (req, res) => {
  try {
    if (req.url === "/healthz" && (req.method === "GET" || req.method === "HEAD")) {
      try {
        await probe("/robots.txt");
        res.writeHead(200, { "Content-Type": "text/plain", "Cache-Control": "no-store" }).end("ok");
      } catch (error) {
        res.writeHead(503, { "Content-Type": "text/plain", "Cache-Control": "no-store" }).end(`next: ${error.message}`);
      }
      return;
    }

    const blocked = await limited(req);
    if (blocked) return sendWebResponse(res, blocked);

    const upstream = http.request(
      { host: NEXT_HOST, port: NEXT_PORT, method: req.method, path: req.url, headers: req.headers, agent },
      (upRes) => {
        res.writeHead(upRes.statusCode ?? 502, upRes.statusMessage, upRes.rawHeaders);
        upRes.pipe(res);
      }
    );
    upstream.on("error", (error) => {
      console.error(`[front] upstream ${req.method} ${req.url}: ${error.message}`);
      if (!res.headersSent) res.writeHead(502, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
      res.end("Bad gateway");
    });
    req.on("aborted", () => upstream.destroy());
    req.pipe(upstream);
  } catch (error) {
    console.error(`[front] ${req.method} ${req.url}: ${error.message}`);
    if (!res.headersSent) res.writeHead(500, { "Content-Type": "text/plain" });
    res.end("Internal error");
  }
});

server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;
server.listen(PORT, "0.0.0.0", () => console.log(`[front] :${PORT} -> next ${NEXT_HOST}:${NEXT_PORT}`));
