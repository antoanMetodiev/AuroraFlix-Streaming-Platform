import { isValidTag } from "./cache-tags.ts";

/**
 * Purges edge-cache tags at Cloudflare (zone purge by tag reaches every data
 * centre, unlike Cache API delete). Called by app/api/internal/purge-cache,
 * which lumo-movies-svc / lumo-series-svc hit when their database triggers
 * report a catalog change. The Free plan allows 5 tag purges a minute, 100
 * tags each; the services batch accordingly and retry on 429.
 */

export type PurgeEnv = {
  zoneId?: string;
  token?: string;
  secret?: string;
  /** The Node server's memory cache (lib/memory-cache.ts); purged first, by the same tags. */
  memory?: { purgeTags(tags: string[]): number } | null;
};
export type PurgeResult = { status: number; body: Record<string, unknown> };

const MAX_TAGS = 100;

/** Constant-time string compare (no early exit on the first difference). */
export function sameSecret(a: string, b: string): boolean {
  if (!a || !b) return false;
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/** Checks the caller and the body, then purges. Never throws. */
export async function handlePurge(
  providedSecret: string | null,
  body: unknown,
  env: PurgeEnv,
  fetchImpl: typeof fetch = fetch
): Promise<PurgeResult> {
  if (!sameSecret(providedSecret ?? "", env.secret ?? "")) return { status: 403, body: { error: "Forbidden" } };
  if (!env.memory && (!env.zoneId || !env.token)) return { status: 503, body: { error: "Cache purge is not configured" } };

  const tags = (body as { tags?: unknown } | null)?.tags;
  if (!Array.isArray(tags) || tags.length === 0 || tags.length > MAX_TAGS || !tags.every(isValidTag)) {
    return { status: 400, body: { error: "Bad tags" } };
  }
  const unique = [...new Set(tags)];

  // On the Node server the copies that matter are in its own memory.
  const memoryPurged = env.memory ? env.memory.purgeTags(unique) : undefined;
  // cloudflare: false = only this server's memory (no zone/token here, or a memory-only copy).
  if (!env.zoneId || !env.token) return { status: 200, body: { purged: unique, memoryPurged, cloudflare: false } };

  try {
    const response = await fetchImpl(`https://api.cloudflare.com/client/v4/zones/${env.zoneId}/purge_cache`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ tags: unique }),
      signal: AbortSignal.timeout(15_000),
    });
    const result = (await response.json().catch(() => null)) as { success?: boolean; errors?: { code?: number; message?: string }[] } | null;
    if (response.ok && result?.success) return { status: 200, body: { purged: unique, ...(memoryPurged === undefined ? {} : { memoryPurged }) } };
    // 429 (or Cloudflare's rate-limit error) tells the service to retry later.
    const limited = response.status === 429 || result?.errors?.some((e) => e.code === 1134 || /rate/i.test(e.message ?? ""));
    return { status: limited ? 429 : 502, body: { error: "Cloudflare refused the purge", errors: result?.errors ?? [], status: response.status } };
  } catch (error) {
    return { status: 502, body: { error: `Cloudflare unreachable: ${(error as Error).message}` } };
  }
}
