import * as Sentry from "@sentry/nextjs";

/**
 * Server-side Sentry. In production the Worker entry (worker.ts) owns the
 * Sentry client; these configs only matter for `next dev` (Node.js).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") await import("./sentry.server.config");
  if (process.env.NEXT_RUNTIME === "edge") await import("./sentry.edge.config");
}

// Server Component, route handler and server action errors → Sentry, with the route.
export const onRequestError = Sentry.captureRequestError;
