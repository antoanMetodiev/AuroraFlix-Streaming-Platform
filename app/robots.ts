import type { MetadataRoute } from "next";
import { robotsRules } from "@/lib/robots-rules";
import { SITE_URL } from "@/lib/seo";

/**
 * Everything public is crawlable; personal pages (account, lists, friends),
 * sign-in and the API aren't worth a crawl. Search result pages already say
 * noindex themselves. SEO-tool crawlers are shut out (lib/robots-rules.ts).
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: robotsRules(),
    sitemap: [`${SITE_URL}/sitemap.xml`, `${SITE_URL}/actors/sitemap.xml`],
    host: SITE_URL,
  };
}
