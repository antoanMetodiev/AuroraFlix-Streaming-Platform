"use client";

import { Play } from "lucide-react";
import { useState } from "react";
import { SectionHeading } from "@/components/movies/details/section-heading";
import { useTranslation } from "@/lib/i18n/locale-context";
import { isYoutubePlaceholder, youtubeEmbedUrl, youtubeId, youtubeThumbnail } from "@/lib/youtube";

/**
 * The trailer as its thumbnail + a play button; YouTube's player loads only
 * on click. Loading it with the page cost ≈1 MB of JavaScript and made the
 * first scroll of a details page stutter (measured 2026-12-06).
 */
export function TrailerSection({ trailerURL }: { trailerURL: string }) {
  const { t } = useTranslation();
  const [playing, setPlaying] = useState(false);
  // maxres first (sharp); hq when this video has none.
  const [lowRes, setLowRes] = useState(false);
  const id = youtubeId(trailerURL);
  if (!id) return null;

  return (
    <section className="mx-auto my-16 max-w-[90rem] px-4 sm:my-24 sm:px-6">
      <SectionHeading>{t("sections.trailer")}</SectionHeading>

      <div className="relative aspect-video w-full max-w-[70rem] overflow-hidden rounded-2xl bg-[#050505] shadow-[0_20px_60px_rgba(0,0,0,0.55),0_0_0_1px_rgba(255,255,255,0.06)] transition-transform duration-400 hover:-translate-y-1">
        {playing ? (
          <iframe
            className="absolute inset-0 h-full w-full border-0"
            src={youtubeEmbedUrl(id)}
            title={t("sections.trailer")}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        ) : (
          <button
            type="button"
            onClick={() => setPlaying(true)}
            aria-label={t("sections.playTrailer")}
            className="group absolute inset-0 h-full w-full cursor-pointer"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- YouTube's own pre-sized thumbnail */}
            <img
              src={youtubeThumbnail(id, lowRes ? "hq" : "maxres")}
              onLoad={(event) => {
                if (!lowRes && isYoutubePlaceholder(event.currentTarget.naturalWidth)) setLowRes(true);
              }}
              onError={() => setLowRes(true)}
              alt=""
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover opacity-90 transition-opacity duration-300 group-hover:opacity-100"
            />
            <span className="absolute inset-0 bg-black/25" aria-hidden />
            <span
              className="absolute top-1/2 left-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-black shadow-[0_8px_30px_rgba(0,0,0,0.5)] transition-transform duration-300 group-hover:scale-110 sm:h-20 sm:w-20"
              aria-hidden
            >
              <Play className="ml-1 h-7 w-7 fill-current sm:h-9 sm:w-9" />
            </span>
          </button>
        )}
      </div>
    </section>
  );
}
