import { handlePurge } from "@/lib/cache-purge";
import { memoryCache } from "@/lib/memory-cache";

/**
 * POST {tags: string[]} with X-Internal-Api-Key — lumo-movies-svc /
 * lumo-series-svc (internal/cachepurge) call this when their database
 * triggers report a catalog change, and it purges those cache tags at
 * Cloudflare, in every data centre. The Cloudflare token stays here; the
 * services only know the shared INTERNAL_SERVICE_SECRET. See lib/cache-purge.ts.
 *
 * On the VM the front (deploy/oracle/front.mjs) sends the same purge to every
 * Next copy; the others get X-Aurora-Memory-Only, so Cloudflare is purged once.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const memoryOnly = request.headers.get("x-aurora-memory-only") === "1";
  const result = await handlePurge(request.headers.get("x-internal-api-key"), body, {
    zoneId: memoryOnly ? undefined : process.env.CF_ZONE_ID,
    token: memoryOnly ? undefined : process.env.CF_CACHE_PURGE_TOKEN,
    secret: process.env.INTERNAL_SERVICE_SECRET,
    memory: memoryCache(),
  });
  if (result.status !== 200) console.error("purge-cache", result.status, JSON.stringify(result.body));
  return Response.json(result.body, { status: result.status, headers: { "Cache-Control": "no-store" } });
}
