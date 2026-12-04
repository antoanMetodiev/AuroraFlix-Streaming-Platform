/**
 * Which gateway the site is using right now — for the admin-only badge
 * (components/admin/gateway-badge.tsx, via /api/admin/gateway-status).
 * Both gateways' /health are probed side by side; "serving" follows the same
 * rule as lib/gateway-fetch.ts: Oracle while it answers, otherwise Render.
 */
import { API_BASE_URL, API_FALLBACK_URL } from "./config.ts";
import type { GatewayName } from "./gateway-fetch.ts";

export const PROBE_TIMEOUT_MS = 5_000;

export type Probe = { ok: boolean; status: number | null; ms: number; error?: string };
export type GatewayStatus = {
  serving: GatewayName | "none";
  oracle: Probe;
  render: Probe | null;
  checkedAt: string;
};

export async function probe(baseUrl: string, fetchImpl: typeof fetch = fetch, timeoutMs = PROBE_TIMEOUT_MS): Promise<Probe> {
  const started = Date.now();
  try {
    const response = await fetchImpl(`${baseUrl}/health`, { cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
    await response.body?.cancel().catch(() => {});
    return { ok: response.ok, status: response.status, ms: Date.now() - started };
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return { ok: false, status: null, ms: Date.now() - started, error: timedOut ? "timeout" : "unreachable" };
  }
}

export async function gatewayStatus(
  { primary = API_BASE_URL, fallback = API_FALLBACK_URL, fetchImpl = fetch, timeoutMs = PROBE_TIMEOUT_MS }: { primary?: string; fallback?: string; fetchImpl?: typeof fetch; timeoutMs?: number } = {}
): Promise<GatewayStatus> {
  const [oracle, render] = await Promise.all([
    probe(primary, fetchImpl, timeoutMs),
    fallback ? probe(fallback, fetchImpl, timeoutMs) : Promise.resolve(null),
  ]);
  const serving = oracle.ok ? "oracle" : render?.ok ? "render" : "none";
  return { serving, oracle, render, checkedAt: new Date().toISOString() };
}
