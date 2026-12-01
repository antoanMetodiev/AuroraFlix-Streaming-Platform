import { forbidden, isAdminRequest } from "@/lib/admin";
import { getSessionAuth } from "@/lib/clerk-auth";

export const runtime = "nodejs";

/**
 * Admin only: how far the actor translations (actor_translations, filled by
 * tools/translations-backfill and the services' insert-time enrich) have got,
 * per catalog — lumo-movies-svc / lumo-series-svc GET
 * /admin/actor-translation-stats (protected: internal secret + the admin's
 * X-Clerk-User-Id). A catalog that doesn't answer comes back as null.
 */
const SERVICES = {
  movies: process.env.MOVIES_SVC_URL ?? "https://lumo-movies-svc.onrender.com",
  series: process.env.SERIES_SVC_URL ?? "https://lumo-series-svc.onrender.com",
} as const;

async function stats(url: string, userId: string) {
  try {
    const response = await fetch(`${url}/admin/actor-translation-stats`, {
      headers: { "X-Internal-Api-Key": process.env.INTERNAL_SERVICE_SECRET ?? "", "X-Clerk-User-Id": userId },
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) {
      console.error(`actor-translation-stats ${url}: ${response.status}`);
      return null;
    }
    return await response.json();
  } catch (error) {
    console.error(`actor-translation-stats ${url} failed`, error);
    return null;
  }
}

export async function GET(request: Request) {
  if (!(await isAdminRequest(request))) return forbidden();
  const { userId } = await getSessionAuth(request);
  if (!userId) return forbidden();
  const [movies, series] = await Promise.all([stats(SERVICES.movies, userId), stats(SERVICES.series, userId)]);
  return Response.json({ movies, series }, { headers: { "Cache-Control": "no-store" } });
}
