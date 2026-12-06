"use client";

import { Check, Play } from "lucide-react";
import { formatReleaseDate } from "@/lib/dates";
import { tmdbImage } from "@/lib/tmdb";
import { FadeInImage } from "@/components/ui/fade-in-image";
import { useTranslation } from "@/lib/i18n/locale-context";
import { progressPercent, type WatchProgress } from "@/lib/watch-progress";
import type { Episode } from "@/types/episode";

/** A real TMDB rating (above 0); "0", "0.0", empty or junk hide the badge. */
export function hasEpisodeRating(rating: string | number | null | undefined): boolean {
  const value = Number(rating);
  return rating != null && rating !== "" && Number.isFinite(value) && value > 0;
}

export function EpisodeCard({
  episode,
  progress,
  onSelect,
  fallbackImage,
}: {
  episode: Episode;
  progress?: WatchProgress;
  onSelect: () => void;
  /** The series' backdrop (TMDB path), shown dimmed when the episode has no still. */
  fallbackImage?: string | null;
}) {
  const { t, locale } = useTranslation();
  const percent = progress && !progress.finished ? progressPercent(progress) : null;
  const description =
    episode.description && episode.description.length > 219 ? `${episode.description.slice(0, 219)}..` : episode.description;
  // w780: the card is at most a third of the page wide on desktop — w1280
  // (~200 KB each) made a season's worth of stills a multi-MB, janky decode.
  const poster = tmdbImage(episode.posterImgURL, "w780");
  // No still on TMDB (common for new or small series): the series' backdrop,
  // dimmed and softened, with the episode number on it, instead of an empty box.
  const fallback = poster ? null : tmdbImage(fallbackImage, "w780");

  return (
    <button
      type="button"
      onClick={onSelect}
      className="group flex w-full flex-col overflow-hidden rounded-2xl bg-foreground/5 text-left ring-1 ring-foreground/10 transition-all duration-300 hover:-translate-y-1 hover:bg-foreground/10 hover:ring-foreground/30 hover:shadow-[0_20px_40px_-15px_rgba(255,255,255,0.35)]"
    >
      <div className="relative aspect-video w-full overflow-hidden">
        {poster && (
          <FadeInImage
            src={poster}
            alt=""
            // A season can be 20+ episodes: only the ones near the screen load.
            loading="lazy"
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="object-cover group-hover:scale-105"
          />
        )}
        {!poster && (
          <div data-episode-fallback className="absolute inset-0 bg-gradient-to-br from-foreground/10 via-foreground/5 to-transparent">
            {fallback && (
              <FadeInImage
                src={fallback}
                alt=""
                loading="lazy"
                sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                className="scale-110 object-cover opacity-35 blur-[2px] group-hover:scale-[1.15]"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-black/10" />
            <div className="absolute inset-0 flex flex-col items-center justify-center text-white">
              <span className="text-[0.65rem] font-semibold tracking-[0.3em] text-white/55 uppercase">{t("episodes.episode")}</span>
              <span className="font-display text-5xl leading-none font-semibold text-white/90 drop-shadow-[0_4px_16px_rgba(0,0,0,0.6)] sm:text-6xl">
                {episode.episodeNumber}
              </span>
            </div>
          </div>
        )}
        <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors duration-300 group-hover:bg-black/40">
          <span className="flex h-11 w-11 scale-75 items-center justify-center rounded-full bg-white/90 text-black opacity-0 transition-all duration-300 group-hover:scale-100 group-hover:opacity-100">
            <Play size={18} className="ml-0.5" fill="currentColor" />
          </span>
        </div>
        {/* TMDB gives 0 to episodes nobody has rated yet: no badge then. */}
        {hasEpisodeRating(episode.tmdbRating) && (
          <span className="absolute top-2.5 right-2.5 rounded-md bg-black/60 px-1.5 py-0.5 text-xs font-semibold text-white backdrop-blur-md">
            ★ {Number(episode.tmdbRating).toFixed(1)}
          </span>
        )}
        {progress?.finished && (
          <span className="absolute top-2.5 left-2.5 flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-0.5 text-xs font-semibold text-white backdrop-blur-md">
            <Check size={13} className="text-emerald-400" />
            {t("episodes.watched")}
          </span>
        )}
        {percent !== null && (
          <span className="absolute inset-x-0 bottom-0 h-1 bg-white/25">
            <span className="block h-full bg-sky-400" style={{ width: `${percent}%` }} />
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-1 text-sm font-semibold text-foreground sm:text-base">
            <span className="text-foreground/50">{episode.episodeNumber}.</span> {episode.episodeTitle}
          </h3>
        </div>
        <p className="text-xs text-foreground/45">
          {formatReleaseDate(episode.airDate, locale)}
          {episode.runtime && (
            <span>
              {" "}
              • {episode.runtime} {t("common.minutes")}
            </span>
          )}
        </p>
        {description && <p className="line-clamp-3 text-xs leading-relaxed text-foreground/60 sm:text-sm">{description}</p>}
      </div>
    </button>
  );
}
