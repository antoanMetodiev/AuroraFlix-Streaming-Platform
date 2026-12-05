/**
 * Product analytics (PostHog, EU Cloud) — what people do on the site:
 * pageviews, clicks, and our own events (play started, player switched,
 * watched 10 / 30 minutes, title and subtitle requests).
 *
 * Cookieless: PostHog sets no cookies and uses no local/session storage, so
 * there is no cookie banner. Visitors are counted by a privacy-preserving
 * hash on PostHog's servers and nobody is identified (person_profiles
 * "never"). Requires Settings → Project → Web analytics → "Enable cookieless
 * tracking" in PostHog, or the events are dropped.
 *
 * The SDK is loaded only once the page is idle (its own chunk), so it adds
 * nothing to the first load; events captured before that are queued.
 * Requests go through our own /ingest (app/ingest/[...path]/route.ts) so
 * ad blockers don't drop them.
 */
import type { PostHog } from "posthog-js";

export const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY ?? "phc_zXa7ryQGF6fzgTuuJXTmSh4P466h8PSUXu3mUQvVko8o";

/** Share of visits with a session replay (masked inputs) — enough to watch real use without weighing on every visit. */
const REPLAY_SAMPLE = 0.1;

type Properties = Record<string, string | number | boolean | null | undefined>;

let client: PostHog | null = null;
let loading = false;
const queue: [string, Properties | undefined][] = [];

function load() {
  if (loading || typeof window === "undefined" || !POSTHOG_KEY) return;
  // Local dev and previews stay out of the numbers.
  if (!/(^|\.)auroraflix\.cloud$/.test(window.location.hostname)) return;
  loading = true;
  import("posthog-js")
    .then(({ default: posthog }) => {
      posthog.init(POSTHOG_KEY, {
        api_host: "/ingest",
        ui_host: "https://eu.posthog.com",
        defaults: "2026-08-30",
        cookieless_mode: "always",
        person_profiles: "never",
        capture_pageview: "history_change",
        // Scroll depth on leaving a page, clicks, Web Vitals. No heatmaps and
        // no dead-click tracking (off 2026-12-05): they sent extra batches
        // through /ingest (a Worker request each) and nobody read them.
        capture_pageleave: true,
        autocapture: true,
        enable_heatmaps: false,
        capture_dead_clicks: false,
        capture_performance: { web_vitals: true },
        // Sentry already reports errors.
        capture_exceptions: false,
        disable_session_recording: true,
        session_recording: { maskAllInputs: true },
        disable_surveys: true,
        // No feature flags on this site: skips the /flags request each visit
        // (~360 Worker requests a day through /ingest).
        advanced_disable_feature_flags: true,
      });
      if (Math.random() < REPLAY_SAMPLE) posthog.startSessionRecording();
      client = posthog;
      for (const [event, properties] of queue.splice(0)) posthog.capture(event, properties);
    })
    .catch(() => {
      loading = false;
    });
}

/** Starts PostHog once the browser is idle. Called once from instrumentation-client.ts. */
export function initAnalytics() {
  if (typeof window === "undefined") return;
  if ("requestIdleCallback" in window) window.requestIdleCallback(load, { timeout: 4_000 });
  else setTimeout(load, 2_000);
}

/** Records one product event; safe to call before PostHog has loaded (queued) or when it never will (no-op). */
export function track(event: string, properties?: Properties) {
  if (typeof window === "undefined") return;
  if (client) client.capture(event, properties);
  else if (queue.length < 50) queue.push([event, properties]);
}
