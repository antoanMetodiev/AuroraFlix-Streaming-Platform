/**
 * Server-side Sentry. In production the Worker entry (worker.ts) owns the
 * Sentry client (@sentry/cloudflare); the Node SDK configs are for `next dev`
 * only. NODE_ENV is fixed at build time, so in a production build these
 * imports are dropped and the Node SDK (OpenTelemetry + all its
 * integrations, ~MBs) never reaches the Worker bundle or its cold start.
 */
export async function register() {
  // The Node server on the Oracle VM (deploy/oracle): no worker.ts there, so the
  // Node SDK is the server's Sentry client. NEXT_PUBLIC_AURORA_RUNTIME is fixed
  // at build time ("node" only in that Docker build), so the Worker build drops
  // this import just like the development one below.
  if (process.env.NEXT_PUBLIC_AURORA_RUNTIME === "node") {
    if (process.env.NEXT_RUNTIME === "nodejs") await import("./sentry.server.config");
    return;
  }
  if (process.env.NODE_ENV !== "development") return;
  if (process.env.NEXT_RUNTIME === "nodejs") await import("./sentry.server.config");
  if (process.env.NEXT_RUNTIME === "edge") await import("./sentry.edge.config");
}

// Server Component, route handler and server action errors → Sentry, with the route.
export { onRequestError } from "./lib/sentry-request-error";
