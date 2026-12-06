/**
 * Browser side of the /api/* rate limit (lib/rate-limit.ts): watches every
 * fetch the page makes and, when one comes back as our limiter's 429, tells
 * the listener how many seconds to wait. RateLimitToast shows it, so every
 * button gets an explanation without each one handling 429 itself.
 */
import { RATE_LIMITED_HEADER } from "./rate-limit.ts";

/** Seconds to wait when this response is our limiter's 429, else null. */
export function rateLimitSeconds(response: Pick<Response, "status" | "headers">): number | null {
  if (response.status !== 429 || response.headers.get(RATE_LIMITED_HEADER) !== "1") return null;
  const seconds = Number(response.headers.get("Retry-After"));
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 60;
}

type FetchHost = { fetch: typeof fetch };
type Listener = (seconds: number) => void;

const listeners = new Set<Listener>();
const patched = new WeakSet<object>();

/**
 * Calls `listener` with the wait in seconds on every limited response.
 * Wraps host.fetch once per host (window by default); returns an unsubscribe.
 * The wrapper only reads status and headers, never the body.
 */
export function onRateLimited(listener: Listener, host: FetchHost = globalThis as unknown as FetchHost): () => void {
  listeners.add(listener);
  if (!patched.has(host) && typeof host.fetch === "function") {
    patched.add(host);
    const original = host.fetch.bind(host);
    host.fetch = (async (...args: Parameters<typeof fetch>) => {
      const response = await original(...args);
      const seconds = rateLimitSeconds(response);
      if (seconds !== null) for (const notify of listeners) notify(seconds);
      return response;
    }) as typeof fetch;
  }
  return () => listeners.delete(listener);
}
