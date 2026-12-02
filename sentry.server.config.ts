import * as Sentry from "@sentry/nextjs";
import { SENTRY_DATA_COLLECTION, SENTRY_DSN, SENTRY_ENVIRONMENT, SENTRY_IGNORE_ERRORS } from "@/lib/sentry-config";

// On Cloudflare this creates no client (worker.ts does) — it's for `next dev`.
if (SENTRY_DSN) {
  Sentry.init({
    dsn: SENTRY_DSN,
    environment: SENTRY_ENVIRONMENT,
    dataCollection: SENTRY_DATA_COLLECTION,
    tracesSampleRate: 0.05,
    ignoreErrors: SENTRY_IGNORE_ERRORS,
  });
}
