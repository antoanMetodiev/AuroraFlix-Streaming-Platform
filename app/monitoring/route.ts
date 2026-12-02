import { SENTRY_DSN } from "@/lib/sentry-config";

/**
 * Sentry tunnel: the browser SDK posts its envelopes here (same origin), and
 * this forwards them to Sentry's ingest — ad blockers block
 * *.ingest.sentry.io but not our own path. Only envelopes for our own DSN
 * pass; cookies, IPs and other headers are not forwarded.
 */
export async function POST(request: Request) {
  if (!SENTRY_DSN) return new Response(null, { status: 404 });

  const body = await request.arrayBuffer();
  if (body.byteLength === 0 || body.byteLength > 1_000_000) return new Response(null, { status: 413 });

  // The envelope's first line is a JSON header that names the DSN.
  const head = new TextDecoder().decode(body.slice(0, Math.min(body.byteLength, 4096)));
  let dsn: URL;
  try {
    dsn = new URL((JSON.parse(head.split("\n", 1)[0]) as { dsn?: string }).dsn ?? "");
  } catch {
    return new Response(null, { status: 400 });
  }
  const ours = new URL(SENTRY_DSN);
  const projectId = ours.pathname.replace(/^\//, "");
  if (dsn.host !== ours.host || dsn.pathname.replace(/^\//, "") !== projectId) {
    return new Response(null, { status: 403 });
  }

  const upstream = await fetch(`https://${ours.host}/api/${projectId}/envelope/`, {
    method: "POST",
    body,
    headers: { "Content-Type": "application/x-sentry-envelope" },
  });
  return new Response(null, { status: upstream.status });
}
