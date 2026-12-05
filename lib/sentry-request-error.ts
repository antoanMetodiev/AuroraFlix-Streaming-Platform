import { captureException, headersToDict, withScope } from "@sentry/core";

/**
 * Next's `onRequestError` hook (instrumentation.ts): Server Component, route
 * handler and server action errors → Sentry, with the route. The same as
 * `captureRequestError` from @sentry/nextjs, but from @sentry/core only:
 * importing @sentry/nextjs on the server pulls its whole Node SDK
 * (OpenTelemetry and every integration) into the Worker bundle and runs it on
 * every cold start, while on Cloudflare the client is worker.ts's anyway
 * (one global Sentry carrier, same version).
 */
type RequestInfo = { path: string; method: string; headers: Record<string, string | string[] | undefined> };
type ErrorContext = { routerKind: string; routePath: string; routeType: string };

/** Next's own control-flow throws (redirect, notFound, dynamic bail-outs) — not errors. */
export function isNextControlFlow(error: unknown): boolean {
  const digest = (error as { digest?: unknown } | null)?.digest;
  return typeof digest === "string" && /^(NEXT_|DYNAMIC_SERVER_USAGE|BAILOUT_TO_CLIENT_SIDE_RENDERING)/.test(digest);
}

export function onRequestError(error: unknown, request: RequestInfo, context: ErrorContext) {
  if (isNextControlFlow(error)) return;
  withScope((scope) => {
    scope.setSDKProcessingMetadata({ normalizedRequest: { headers: headersToDict(request.headers), method: request.method } });
    scope.setContext("nextjs", {
      request_path: request.path,
      router_kind: context.routerKind,
      router_path: context.routePath,
      route_type: context.routeType,
    });
    scope.setTransactionName(`${request.method} ${context.routePath}`);
    captureException(error, { mechanism: { handled: false, type: "auto.function.nextjs.on_request_error" } });
  });
}
