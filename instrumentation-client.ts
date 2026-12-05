import * as Sentry from "@sentry/nextjs";
import { initAnalytics } from "@/lib/analytics";
import { SENTRY_DATA_COLLECTION, SENTRY_DSN, SENTRY_ENVIRONMENT, SENTRY_IGNORE_ERRORS, SENTRY_TUNNEL } from "@/lib/sentry-config";

/**
 * Browser error tracking (Sentry): uncaught errors and promise rejections,
 * and a 10% sample of page loads / navigations with Web Vitals. No session
 * replay (removed 2026-12-05): its on-error buffer recorded every visitor's
 * DOM all the time (main-thread work that slowed clicks, ~70 KB of JS) for a
 * replay only an error would ever send. PostHog keeps a 10% replay sample.
 */
if (SENTRY_DSN) {
  Sentry.init({
    dsn: SENTRY_DSN,
    environment: SENTRY_ENVIRONMENT,
    tunnel: SENTRY_TUNNEL,
    dataCollection: SENTRY_DATA_COLLECTION,
    tracesSampleRate: 0.1,
    // No "release health" sessions: they sent an envelope on every page load
    // and navigation (~1 800 Worker requests a day through /monitoring) for
    // crash-free-rate numbers nobody looks at. Errors and traces still go.
    integrations: (defaults) => defaults.filter((integration) => integration.name !== "BrowserSession"),
    // Only our own code — not extensions, injected scripts or the players' iframes.
    allowUrls: [/^https?:\/\/(www\.)?auroraflix\.cloud\//, /^https?:\/\/localhost(:\d+)?\//, /^\/_next\//],
    ignoreErrors: SENTRY_IGNORE_ERRORS,
    denyUrls: [/^chrome-extension:\/\//, /^moz-extension:\/\//, /^safari-(web-)?extension:\/\//],
    beforeBreadcrumb(breadcrumb) {
      // The Sentry tunnel's own requests aren't interesting breadcrumbs.
      if (breadcrumb.category === "fetch" && String(breadcrumb.data?.url ?? "").includes(SENTRY_TUNNEL)) return null;
      return breadcrumb;
    },
  });
}

// Product analytics (PostHog) — loads itself once the page is idle.
initAnalytics();

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
