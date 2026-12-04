/**
 * robots.txt rules (app/robots.ts). No imports: the node test runner loads it
 * as it is.
 *
 * Crawlers listed in BLOCKED_CRAWLERS get "Disallow: /": SEO-tool bots that
 * render every detail page (each render is a cold Worker start, 400–900 ms
 * CPU) and bring no visitors. Search engines stay allowed. Crawlers that
 * ignore robots.txt are blocked by a Cloudflare WAF rule instead
 * (see oracle-migration.md / CLAUDE.md).
 */
export const BLOCKED_CRAWLERS = ["SemrushBot", "SiteAuditBot", "SemrushBot-BA", "SemrushBot-SI", "SemrushBot-SWA"];

export const PRIVATE_PATHS = ["/api/", "/account", "/sign-in", "/sign-up", "/friends", "/watchlist", "/playlists"];

export type RobotsRule = { userAgent: string | string[]; allow?: string; disallow: string | string[] };

export function robotsRules(): RobotsRule[] {
  return [
    { userAgent: "*", allow: "/", disallow: PRIVATE_PATHS },
    { userAgent: BLOCKED_CRAWLERS, disallow: "/" },
  ];
}
