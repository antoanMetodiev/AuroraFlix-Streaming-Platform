/**
 * Gateway calls with a fallback: the primary gateway (Oracle, through the
 * Cloudflare Tunnel) is tried first; if it is unreachable, the same request
 * goes to the Render gateway, which stays live as the backup
 * (oracle-migration.md, Phase 3). Both talk to the same databases, so either
 * answer is the real one.
 *
 * When does a request fall back?
 * - Any method: the primary could not be reached at all (network error), or
 *   Cloudflare answered for it with an origin error (520–530: tunnel down,
 *   cloudflared can't reach the gateway, …). The gateway never saw the request,
 *   so repeating it is safe even for POST/PUT/DELETE.
 * - GET/HEAD only: also on 502/503/504 from the gateway itself, and when the
 *   primary has not answered within PRIMARY_TIMEOUT_MS. Writes are never
 *   repeated on those, because the gateway may already have applied them.
 */
import { API_BASE_URL, API_FALLBACK_URL } from "./config.ts";
import { recordServed } from "./served-by.ts";

export const PRIMARY_TIMEOUT_MS = 8_000;

/** Cloudflare's own "origin unreachable" answers (no gateway involved). */
const EDGE_ORIGIN_ERRORS = new Set([520, 521, 522, 523, 524, 525, 526, 530]);
/** Gateway-side failures worth repeating on the backup — reads only. */
const GATEWAY_ERRORS = new Set([502, 503, 504]);

export type GatewayFetchOptions = {
  primary?: string;
  fallback?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Told which gateway gave the answer that is returned. */
  onServed?: (gateway: GatewayName) => void;
};

/** "oracle" = the primary, "render" = the backup. */
export type GatewayName = "oracle" | "render";

function isIdempotent(method: string) {
  return method === "GET" || method === "HEAD";
}

export function shouldFallBack(method: string, status: number) {
  if (EDGE_ORIGIN_ERRORS.has(status)) return true;
  return isIdempotent(method) && GATEWAY_ERRORS.has(status);
}

export async function gatewayFetch(
  url: string,
  init: RequestInit = {},
  { primary = API_BASE_URL, fallback = API_FALLBACK_URL, fetchImpl = fetch, timeoutMs = PRIMARY_TIMEOUT_MS, onServed }: GatewayFetchOptions = {}
): Promise<Response> {
  if (!fallback || fallback === primary || !url.startsWith(primary)) {
    const response = await fetchImpl(url, init);
    recordServed("oracle", url);
    onServed?.("oracle");
    return response;
  }

  const method = (init.method ?? "GET").toUpperCase();
  const callerSignal = init.signal ?? undefined;
  const signal = isIdempotent(method)
    ? AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(callerSignal ? [callerSignal] : [])])
    : callerSignal;

  try {
    const response = await fetchImpl(url, { ...init, signal });
    if (!shouldFallBack(method, response.status)) {
      recordServed("oracle", url);
      onServed?.("oracle");
      return response;
    }
    await response.body?.cancel().catch(() => {});
  } catch (error) {
    // The caller's own abort/timeout is final — don't start a second request.
    if (callerSignal?.aborted) throw error;
  }
  const response = await fetchImpl(fallback + url.slice(primary.length), init);
  recordServed("render", url);
  onServed?.("render");
  return response;
}
