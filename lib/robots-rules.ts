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

/**
 * Public but not worth a crawl (owner's decision 2026-12-05): Googlebot read
 * ~47 000 actor pages a day, ~42% of the Worker's CPU (billed above 30M
 * ms/month), while Search Console showed 0 clicks and 0 impressions on any
 * actor page; nearly all Google visitors search "auroraflix" and land on /.
 * Remove the entry to let search engines back in.
 */
export const NO_CRAWL_PATHS = ["/actors/"];

export type RobotsRule = { userAgent: string | string[]; allow?: string; disallow: string | string[] };

export function robotsRules(): RobotsRule[] {
  return [
    { userAgent: "*", allow: "/", disallow: [...PRIVATE_PATHS, ...NO_CRAWL_PATHS] },
    { userAgent: BLOCKED_CRAWLERS, disallow: "/" },
  ];
}
