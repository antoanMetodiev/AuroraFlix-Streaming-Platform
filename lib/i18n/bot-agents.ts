/**
 * Search engines and link previews (lowercase substrings of the User-Agent).
 * They crawl from US/other IPs, but the Bulgarian pages are the ones meant to
 * be indexed, so they always get Bulgarian (detect-locale.ts). The Cloudflare
 * rule that picks the cached page's language (lib/html-cache-rules.ts) uses
 * the same list, so both agree. No imports: front.mjs loads it as it is.
 */
export const BOT_AGENT_WORDS = [
  "bot",
  "crawl",
  "spider",
  "slurp",
  "bingpreview",
  "facebookexternalhit",
  "embedly",
  "whatsapp",
  "telegram",
  "discord",
  "preview",
  "lighthouse",
] as const;

export const BOT_RE = new RegExp(BOT_AGENT_WORDS.join("|"), "i");
