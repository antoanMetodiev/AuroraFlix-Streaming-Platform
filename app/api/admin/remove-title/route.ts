import { forbidden, isAdminRequest } from "@/lib/admin";
import { getSessionAuth } from "@/lib/clerk-auth";
import { purgeTitleDetails } from "@/lib/edge-cache";

export const runtime = "nodejs";

/**
 * The admin's "Remove (DMCA)" button on a details page (see /dmca): deletes
 * the movie / series and blocks its TMDB id so nothing adds it back —
 * lumo-movies-svc / lumo-series-svc POST /admin/remove-title, which only
 * the internal service secret opens (their protected paths also want an
 * X-Clerk-User-Id: the admin's). Admin only; checked here.
 *
 *   POST {type: "movie" | "series", tmdbId, reason?} → {title, removed}
 */
const SERVICES = {
  movie: process.env.MOVIES_SVC_URL ?? "https://lumo-movies-svc.onrender.com",
  series: process.env.SERIES_SVC_URL ?? "https://lumo-series-svc.onrender.com",
} as const;

export async function POST(request: Request) {
  if (!(await isAdminRequest(request))) return forbidden();
  const { userId } = await getSessionAuth(request);
  if (!userId) return forbidden();

  let body: { type?: unknown; tmdbId?: unknown; reason?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }
  const type = body.type === "movie" || body.type === "series" ? body.type : null;
  const tmdbId = String(body.tmdbId ?? "");
  if (!type || !/^\d+$/.test(tmdbId)) return Response.json({ error: "Bad request" }, { status: 400 });
  const reason = typeof body.reason === "string" ? body.reason.slice(0, 500) : "";

  try {
    const response = await fetch(`${SERVICES[type]}/admin/remove-title`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Internal-Api-Key": process.env.INTERNAL_SERVICE_SECRET ?? "",
        "X-Clerk-User-Id": userId,
      },
      body: JSON.stringify({ tmdbId, reason }),
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
    });
    const text = await response.text();
    if (!response.ok) {
      console.error(`remove-title ${type} ${tmdbId}: ${response.status} ${text.slice(0, 200)}`);
      return Response.json({ error: "The catalog service refused the removal" }, { status: 502 });
    }
    // Gone from the catalog — gone from the edge cache too (lib/edge-cache.ts).
    await purgeTitleDetails(type, tmdbId);
    return new Response(text, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  } catch (error) {
    console.error(`remove-title ${type} ${tmdbId} failed`, error);
    return Response.json({ error: "Upstream request failed" }, { status: 502 });
  }
}
