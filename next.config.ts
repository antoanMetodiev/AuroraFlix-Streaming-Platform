import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const nextConfig: NextConfig = {
  images: {
    // Every image here (TMDB posters/backdrops, Clerk avatars, Cloudinary)
    // already comes pre-sized from its own CDN — lib/tmdb.ts's tmdbImage()
    // picks a TMDB width variant (w185/w342/.../original) per usage context,
    // same idea for the others. Next's own optimizer would otherwise proxy
    // every image through this app's server (browser -> Next server -> origin
    // CDN -> Next resizes/reencodes -> browser) for no real benefit on top of
    // that, just added latency — unoptimized skips the proxy entirely so the
    // browser fetches straight from the origin CDN.
    unoptimized: true,
    // 70 is the framework default; 40 is used for the heavily blurred/dimmed
    // page background, which doesn't need much fidelity to look right.
    qualities: [40, 70],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "image.tmdb.org",
        pathname: "/t/p/**",
      },
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
        pathname: "/dxkloyfs1/**",
      },
      {
        // Clerk's own avatar CDN — used both by useUser()'s imageUrl (see
        // CommentsSection's own comment form) and by comment authors'
        // avatars synced into lumo-user-svc's profileImageURL.
        protocol: "https",
        hostname: "img.clerk.com",
      },
    ],
  },
  // PostHog posts to /ingest/e/, /ingest/flags/ … with the slash; the default
  // 308 to the slash-less URL would cost every event a round trip.
  // Pages keep their canonical (slash-less) URL in <link rel="canonical">.
  skipTrailingSlashRedirect: true,
  // A short address to type with a TV remote (into the Downloader app) for
  // the 32-bit APK Android TVs need.
  async redirects() {
    return [{ source: "/tv", destination: "/downloads/auroraflix-tv.apk", permanent: false }];
  },
};

// Sentry: uploads the source maps (so stack traces show our real code, not
// minified chunks) when SENTRY_AUTH_TOKEN is set in the build — Workers
// Builds → Settings → Build variables. Without it the build just skips the
// upload. The maps are deleted after upload, so they are never served.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG ?? "auroraflix",
  project: process.env.SENTRY_PROJECT ?? "auroraflix-web",
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  telemetry: false,
  widenClientFileUpload: true,
  sourcemaps: { deleteSourcemapsAfterUpload: true },
  webpack: { treeshake: { removeDebugLogging: true } },
});
