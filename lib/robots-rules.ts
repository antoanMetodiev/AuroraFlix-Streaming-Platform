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
export const BLOCKED_CRAWLERS = [
  "SemrushBot",
  "SiteAuditBot",
  "SemrushBot-BA",
  "SemrushBot-SI",
  "SemrushBot-SWA",
  // 2026-12-05: AhrefsBot ~13 000 and MJ12bot ~2 300 actor/details pages a day.
  "AhrefsBot",
  "AhrefsSiteAudit",
  "MJ12bot",
  "DotBot",
  "BLEXBot",
  "DataForSeoBot",
  "barkrowler",
  "serpstatbot",
];

export const PRIVATE_PATHS = ["/api/", "/account", "/sign-in", "/sign-up", "/friends", "/watchlist", "/playlists"];

export type RobotsRule = { userAgent: string | string[]; allow?: string; disallow: string | string[] };

export function robotsRules(): RobotsRule[] {
  return [
    { userAgent: "*", allow: "/", disallow: PRIVATE_PATHS },
    { userAgent: BLOCKED_CRAWLERS, disallow: "/" },
  ];
}
