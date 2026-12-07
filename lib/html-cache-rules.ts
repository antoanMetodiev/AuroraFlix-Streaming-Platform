/**
 * The Cloudflare zone rules behind the page cache (lib/html-cache.ts), made
 * from the same lists the server uses, so the two can't drift apart:
 *
 *  1. two URL rewrite rules (phase http_request_transform) that put the
 *     visitor's language first in the query (`__lc=bg&…` / `__lc=en&…`) —
 *     the same decision as lib/i18n/detect-locale.ts: saved cookie, else
 *     crawlers → bg, else Bulgaria → bg, anywhere else → en;
 *  2. one cache rule (phase http_request_cache_settings) that makes those
 *     requests eligible for cache. The origin decides per response
 *     (Cloudflare-CDN-Cache-Control): only shareable pages are kept.
 *
 * Applied by hand through the Cloudflare API (see `rulesJson()`); the test
 * pins the expressions.
 */
import { BOT_AGENT_WORDS } from "./i18n/bot-agents.ts";
import { CACHED_EXACT, CACHED_PREFIXES, LOCALE_PARAM, PERSONAL_COOKIES } from "./html-cache.ts";
import { LOCALE_COOKIE_NAME } from "./i18n/locale-cookie.ts";

export const SITE_HOST = "auroraflix.cloud";
export const RULE_REFS = { bg: "aurora_html_locale_bg", en: "aurora_html_locale_en", cache: "aurora_html_cache" } as const;

const q = (s: string) => JSON.stringify(s);
const or = (parts: string[]) => `(${parts.join(" or ")})`;

/** The requests whose page may come from the cache (before the language is added). */
export function candidateExpression(): string {
  const path = "http.request.uri.path";
  const paths = or([
    `${path} in {${CACHED_EXACT.map(q).join(" ")}}`,
    ...CACHED_PREFIXES.map((p) => `starts_with(${path}, ${q(p)})`),
  ]);
  const personal = or(PERSONAL_COOKIES.map((c) => `http.cookie contains ${q(c)}`));
  return [
    `(http.host eq ${q(SITE_HOST)})`,
    `(http.request.method eq "GET")`,
    paths,
    `not (http.request.uri.query contains "_rsc")`,
    `not ${personal}`,
  ].join(" and ");
}

/** Bulgarian, as detectLocale decides it (unknown country / Tor → bg, its default). */
export function bulgarianExpression(): string {
  const cookie = (v: string) => `http.cookie contains ${q(`${LOCALE_COOKIE_NAME}=${v}`)}`;
  const bot = or(BOT_AGENT_WORDS.map((w) => `lower(http.user_agent) contains ${q(w)}`));
  return `(${cookie("bg")} or (not ${cookie("en")} and (${bot} or ip.src.country in {"BG" "XX" "T1"})))`;
}

type Rule = { ref: string; description: string; expression: string; action: string; action_parameters: unknown; enabled: boolean };

export function localeRules(): Rule[] {
  const base = candidateExpression();
  const bg = bulgarianExpression();
  const rewrite = (locale: "bg" | "en") => ({
    uri: { query: { expression: `concat(${q(`${LOCALE_PARAM}=${locale}&`)}, http.request.uri.query)` } },
  });
  return [
    { ref: RULE_REFS.bg, description: "AuroraFlix page cache: language bg into the cache key", expression: `${base} and ${bg}`, action: "rewrite", action_parameters: rewrite("bg"), enabled: true },
    { ref: RULE_REFS.en, description: "AuroraFlix page cache: language en into the cache key", expression: `${base} and not ${bg}`, action: "rewrite", action_parameters: rewrite("en"), enabled: true },
  ];
}

export function cacheRule(): Rule {
  return {
    ref: RULE_REFS.cache,
    description: "AuroraFlix page cache: signed-out page loads (origin decides per response)",
    // In this phase the query already carries the language.
    expression: `${candidateExpression()} and (http.request.uri.query contains ${q(`${LOCALE_PARAM}=`)})`,
    action: "set_cache_settings",
    action_parameters: { cache: true, edge_ttl: { mode: "respect_origin" }, browser_ttl: { mode: "respect_origin" } },
    enabled: true,
  };
}
