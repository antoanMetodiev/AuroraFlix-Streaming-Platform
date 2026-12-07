import { cache } from "react";
import { cookies, headers } from "next/headers";
import { isLocale, type Locale } from "./dictionary";
import { LOCALE_HEADER } from "../html-cache";
import { detectLocale } from "./detect-locale";
import { LOCALE_COOKIE_NAME } from "./locale-cookie";

/**
 * The language of the request being rendered. A page Cloudflare may cache
 * comes with the language of its cache key (X-Aurora-Locale, set by the front
 * from `__lc`, see lib/html-cache.ts), and that is the one rendered;
 * otherwise the visitor's saved choice, else by country (see detectLocale). Cached per request, so the root
 * layout, the pages' metadata and every API call (lib/api.ts asks the
 * backend for that language's titles and descriptions) agree on one value.
 */
export const getRequestLocale = cache(async (): Promise<Locale> => {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  const keyed = headerStore.get(LOCALE_HEADER);
  if (isLocale(keyed)) return keyed;
  return detectLocale({
    savedLocale: cookieStore.get(LOCALE_COOKIE_NAME)?.value,
    userAgent: headerStore.get("user-agent"),
    country: headerStore.get("cf-ipcountry"),
    acceptLanguage: headerStore.get("accept-language"),
  });
});
