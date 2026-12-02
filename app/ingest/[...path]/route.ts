/**
 * PostHog reverse proxy: the browser SDK sends to /ingest/* on our own
 * domain (ad blockers drop *.posthog.com), and this forwards to PostHog's
 * EU Cloud — /ingest/static/* (the SDK's lazy bundles) to the assets host,
 * everything else to the ingestion host. Cookies are not forwarded.
 */
const API_HOST = "eu.i.posthog.com";
const ASSET_HOST = "eu-assets.i.posthog.com";

async function proxy(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const host = path[0] === "static" ? ASSET_HOST : API_HOST;
  const incoming = new URL(request.url);
  // The path as sent, trailing slash included (/ingest/e/ → /e/).
  const target = `https://${host}${incoming.pathname.replace(/^\/ingest/, "")}${incoming.search}`;

  const headers = new Headers();
  for (const name of ["content-type", "content-encoding", "user-agent", "accept", "accept-encoding"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  // The visitor's IP, for PostHog's cookieless visitor hash (it drops the IP itself before storing).
  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (ip) headers.set("x-forwarded-for", ip);

  const upstream = await fetch(target, {
    method: request.method,
    headers,
    body: request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer(),
  });
  const responseHeaders = new Headers();
  // Not content-encoding: fetch already decompressed the body.
  for (const name of ["content-type", "cache-control"]) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}

export { proxy as GET, proxy as POST };
