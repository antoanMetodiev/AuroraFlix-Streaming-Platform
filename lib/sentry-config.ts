/**
 * Sentry settings shared by the browser (instrumentation-client.ts), the
 * Worker (worker.ts), `next dev` (sentry.server.config.ts) and the tunnel
 * route (app/monitoring/route.ts).
 *
 * The DSN isn't a secret — it only lets a client *send* events, and every
 * browser sees it anyway. NEXT_PUBLIC_SENTRY_DSN="" turns Sentry off.
 */
export const SENTRY_DSN =
  process.env.NEXT_PUBLIC_SENTRY_DSN ??
  "https://2714c64e79ddf5bbdbc3fcaaf721a1dd@o4512533280129024.ingest.de.sentry.io/4512533289173072";

export const SENTRY_ENVIRONMENT = process.env.NODE_ENV === "production" ? "production" : "development";

/** Browser events go through our own origin (/monitoring) so ad blockers don't eat them. */
export const SENTRY_TUNNEL = "/monitoring";

/**
 * Errors that are noise, not bugs: browser extensions, flaky networks,
 * the embed players' iframes, and React/Next control flow.
 */
export const SENTRY_IGNORE_ERRORS: (string | RegExp)[] = [
  "ResizeObserver loop limit exceeded",
  "ResizeObserver loop completed with undelivered notifications",
  "Non-Error promise rejection captured",
  /^AbortError/,
  "The operation was aborted",
  "The user aborted a request",
  /^NetworkError when attempting to fetch resource/,
  /^Failed to fetch$/,
  /^Load failed$/,
  /^cancelled$/,
  "NEXT_NOT_FOUND",
  "NEXT_REDIRECT",
  "NEXT_HTTP_ERROR_FALLBACK",
  // Autoplay: the player tries play() before the user taps.
  /play\(\) (request was interrupted|failed because the user didn't interact)/,
  /NotAllowedError: The request is not allowed by the user agent/,
];

/**
 * No IPs / user fields, no cookies (Clerk session) and no request bodies —
 * headers, URLs and query strings stay (Sentry still filters key/token-like
 * values out of them).
 */
export const SENTRY_DATA_COLLECTION = { userInfo: false, cookies: false, httpBodies: [] as [] };
