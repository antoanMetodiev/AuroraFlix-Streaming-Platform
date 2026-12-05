import { Clapperboard, Globe, Languages, TrendingUp, Tv, Wallet, type LucideIcon } from "lucide-react";
import { FaFacebook, FaImdb, FaInstagram, FaTiktok, FaXTwitter, FaYoutube } from "react-icons/fa6";
import { BRAND_CHIP, CHIP_BASE, type ChipBrand } from "@/lib/brand-chips";
import { SectionHeading } from "@/components/movies/details/section-heading";
import { FadeInImage } from "@/components/ui/fade-in-image";
import { getRecordFacts } from "@/lib/api";
import { TOP_NETWORKS } from "@/lib/networks";
import { getRequestLocale } from "@/lib/i18n/request-locale";
import { translate } from "@/lib/i18n/translate";
import { tmdbImage } from "@/lib/tmdb";
import type { Locale, TranslationKey } from "@/lib/i18n/dictionary";
import type { RecordFacts } from "@/types/facts";

function languageName(code: string, locale: Locale) {
  try {
    const name = new Intl.DisplayNames([locale], { type: "language" }).of(code);
    return name ? name.charAt(0).toLocaleUpperCase(locale) + name.slice(1) : code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

const MAX_CREW = 3;

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

function jobLabel(job: string, locale: Locale) {
  try {
    return translate(`facts.job.${job}` as TranslationKey, locale) ?? job;
  } catch {
    return job;
  }
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

type Page = { href: string; label: string; Icon: React.ComponentType<{ size?: number; className?: string }>; brand: ChipBrand };

function officialPages(facts: RecordFacts, locale: Locale): Page[] {
  const pages: (Page | null)[] = [
    facts.homepage ? { href: facts.homepage, label: translate("facts.homepage", locale), Icon: Globe, brand: "homepage" } : null,
    facts.imdbId ? { href: `https://www.imdb.com/title/${facts.imdbId}/`, label: "IMDb", Icon: FaImdb, brand: "imdb" } : null,
    facts.facebookId ? { href: `https://www.facebook.com/${facts.facebookId}`, label: "Facebook", Icon: FaFacebook, brand: "facebook" } : null,
    facts.instagramId ? { href: `https://www.instagram.com/${facts.instagramId}/`, label: "Instagram", Icon: FaInstagram, brand: "instagram" } : null,
    facts.twitterId ? { href: `https://x.com/${facts.twitterId}`, label: "X", Icon: FaXTwitter, brand: "x" } : null,
    facts.tiktokId ? { href: `https://www.tiktok.com/@${facts.tiktokId}`, label: "TikTok", Icon: FaTiktok, brand: "tiktok" } : null,
    facts.youtubeId
      ? { href: `https://www.youtube.com/${facts.youtubeId.startsWith("@") ? facts.youtubeId : `@${facts.youtubeId}`}`, label: "YouTube", Icon: FaYoutube, brand: "youtube" }
      : null,
  ];
  return pages.filter((page): page is Page => page !== null);
}

/**
 * The details page's "Information" section — TMDB's Facts sidebar, as its own
 * section under the overview: the people behind the title (director /
 * writers, a series' creators) with their photos, the key numbers as tiles
 * (original title and language, budget and revenue, network), and the
 * official / social pages. Filled by tools/translations-backfill and, for new
 * titles, the services' internal/enrich. Renders nothing until a title has
 * facts.
 */
export async function FactsSection({ type, tmdbId }: { type: "movie" | "series"; tmdbId?: string | null }) {
  const [facts, locale] = await Promise.all([getRecordFacts(type, tmdbId), getRequestLocale()]);
  if (!facts) return null;

  const t = (key: TranslationKey) => translate(key, locale);
  const tiles = [
    facts.originalTitle ? { Icon: Clapperboard, label: t("facts.originalTitle"), value: facts.originalTitle } : null,
    facts.originalLanguage ? { Icon: Languages, label: t("facts.originalLanguage"), value: languageName(facts.originalLanguage, locale) } : null,
    facts.budget ? { Icon: Wallet, label: t("facts.budget"), value: usd.format(facts.budget) } : null,
    facts.revenue ? { Icon: TrendingUp, label: t("facts.revenue"), value: usd.format(facts.revenue) } : null,
    // Only the main (first) network — an anime can list 30 local stations.
    // The ten from the /series filter show their logo in place of the icon.
    facts.networks?.length
      ? { Icon: Tv, label: t("facts.networks"), value: facts.networks[0], logo: TOP_NETWORKS.find((n) => n.name === facts.networks?.[0])?.logo as string | undefined }
      : null,
  ].filter((tile): tile is { Icon: LucideIcon; label: string; value: string; logo?: string } => tile !== null);
  // At most three people — any more and the card gets crowded.
  const crew = (facts.crew ?? []).slice(0, MAX_CREW);
  const pages = officialPages(facts, locale);
  if (tiles.length === 0 && crew.length === 0 && pages.length === 0) return null;

  return (
    <section className="mx-auto max-w-[100rem] px-4 pb-14 sm:px-6 sm:pb-20 lg:px-8">
      <SectionHeading>{t("facts.title")}</SectionHeading>

      <div className={`grid gap-4 ${crew.length > 0 && tiles.length > 0 ? "lg:grid-cols-5" : ""}`}>
        {crew.length > 0 && (
          <div className="rounded-3xl border border-white/10 bg-gradient-to-br from-white/[0.08] via-white/[0.03] to-transparent p-5 sm:p-6 lg:col-span-2">
            <p className="text-[0.6875rem] font-bold tracking-[0.2em] text-foreground/45 uppercase">{t("facts.crew")}</p>
            <ul className="mt-3 divide-y divide-white/[0.08]">
              {crew.map((member) => {
                const photo = tmdbImage(member.profilePath, "w300");
                return (
                  <li key={member.id} className="flex items-center gap-3 py-3 last:pb-0 sm:gap-4 sm:py-4">
                    <span className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-white/25 to-white/5 text-sm font-bold text-white ring-2 ring-white/15 sm:h-14 sm:w-14">
                      {photo ? <FadeInImage src={photo} alt={member.name} sizes="56px" className="object-cover" /> : initials(member.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[0.9375rem] font-semibold text-foreground sm:text-base">{member.name}</span>
                      <span className="mt-1.5 flex flex-wrap gap-1.5">
                        {member.jobs.map((job) => (
                          <span key={job} className="rounded-full bg-white/10 px-2.5 py-0.5 text-[0.6875rem] font-medium text-foreground/75">
                            {jobLabel(job, locale)}
                          </span>
                        ))}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {tiles.length > 0 && (
          <div
            className={`grid grid-cols-2 gap-4 ${crew.length > 0 ? "lg:col-span-3" : "sm:grid-cols-3 lg:grid-cols-5"} ${
              crew.length > 0 && tiles.length > 2 ? "content-start" : ""
            }`}
          >
            {tiles.map(({ Icon, label, value, logo }) => (
              <div
                key={label}
                className="group relative overflow-hidden rounded-3xl border border-white/10 bg-white/[0.04] p-5 transition-colors duration-300 hover:border-white/20 hover:bg-white/[0.07]"
              >
                <Icon aria-hidden className="pointer-events-none absolute -right-4 -bottom-4 h-24 w-24 text-white/[0.05] transition-transform duration-500 group-hover:scale-110" />
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-neutral-900 shadow-[0_6px_20px_-6px_rgba(255,255,255,0.5)]">
                  <Icon size={18} />
                </span>
                <p className="mt-4 text-[0.6875rem] font-bold tracking-[0.18em] text-foreground/45 uppercase">{label}</p>
                <div className="mt-1 flex items-center justify-between gap-3">
                  <p className="min-w-0 text-lg leading-snug font-bold break-words text-foreground sm:text-xl">{value}</p>
                  {logo && (
                    // The network's logo, square, beside its name (the ten /series filter networks only).
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white p-1.5 shadow-[0_6px_20px_-6px_rgba(255,255,255,0.5)]">
                      {/* eslint-disable-next-line @next/next/no-img-element -- a small TMDB logo, same as the /series network filter */}
                      <img src={tmdbImage(logo, "w300") ?? ""} alt="" className="max-h-full max-w-full object-contain" loading="lazy" />
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {pages.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          {pages.map(({ href, label, Icon, brand }) => (
            <a key={href} href={href} target="_blank" rel="noopener noreferrer nofollow" className={`${CHIP_BASE} ${BRAND_CHIP[brand].chip}`}>
              <Icon size={15} className={`transition-colors duration-300 ${BRAND_CHIP[brand].icon}`} />
              {label}
            </a>
          ))}
        </div>
      )}
    </section>
  );
}
