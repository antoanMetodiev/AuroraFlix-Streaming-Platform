import type { MetadataRoute } from "next";
import { robotsRules } from "@/lib/robots-rules";
import { SITE_URL } from "@/lib/seo";

/**
 * Everything public is crawlable; personal pages (account, lists, friends),
 * sign-in, the API and the actor pages aren't worth a crawl. Search result pages already say
 * noindex themselves. SEO-tool crawlers are shut out (lib/robots-rules.ts).
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: robotsRules(),
    // No actors sitemap: actor pages are off-limits to crawlers (NO_CRAWL_PATHS).
    sitemap: [`${SITE_URL}/sitemap.xml`],
    host: SITE_URL,
  };
}
