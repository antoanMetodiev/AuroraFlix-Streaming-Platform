import { parseGenres } from "@/lib/genres";
import { getRequestLocale } from "@/lib/i18n/request-locale";
import { genreLabel } from "@/lib/i18n/translate";
import { watchGuide } from "@/lib/watch-guide";
import type { Movie } from "@/types/movie";
import type { Series } from "@/types/series";

/**
 * "Как да гледам … онлайн?" — our own short text about the title, below the
 * facts. The synopsis is the same on every streaming site; this paragraph is
 * not (see lib/watch-guide.ts). Plain server HTML, no JS, no images.
 */
export async function WatchGuideSection({ record, type }: { record: Movie | Series; type: "movie" | "series" }) {
  const locale = await getRequestLocale();
  const episodes = type === "series" ? ((record as Series).allEpisodes ?? []) : [];
  const seasons = new Set(episodes.map((episode) => episode.season).filter(Boolean)).size;

  const guide = watchGuide(
    {
      title: record.title,
      originalTitle: record.originalTitle,
      releaseDate: record.releaseDate,
      genres: parseGenres(record.genres).map((genre) => genreLabel(genre, locale)),
      cast: (record.castList ?? []).map((actor) => actor.nameInRealLife),
      hasBgAudio: (record as { hasBgAudio?: boolean }).hasBgAudio === true,
      seasons,
    },
    type,
    locale
  );

  return (
    <section className="mx-auto max-w-[100rem] px-4 pb-14 sm:px-6 sm:pb-20 lg:px-8">
      <h2 className="mb-3 font-display text-lg font-semibold tracking-tight text-foreground sm:text-xl">{guide.heading}</h2>
      <p className="max-w-3xl text-sm leading-relaxed text-foreground/65 sm:text-base">{guide.text}</p>
    </section>
  );
}
