import type { Metadata } from "next";
import { CinemaRecordListPage } from "@/components/movies/cinema-record-list-page";
import type { SortOption } from "@/lib/api";
import { listingMetadata } from "@/lib/seo";

/**
 * "Сериали с БГ аудио" — its own indexable page, so a search for
 * "сериали с бг аудио" can land here (/series?audio=bg points its canonical
 * here). The same list as the БГ аудио filter.
 */
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ genre?: string; year?: string; actor?: string; about?: string; sort?: string; page?: string }>;
}): Promise<Metadata> {
  const { genre, year, actor, about, sort, page } = await searchParams;
  return listingMetadata({ type: "series", page, bgAudio: true, genre, filtered: Boolean(about || year || actor || sort) });
}

export default async function SeriesBgAudioPage({
  searchParams,
}: {
  searchParams: Promise<{ genre?: string; year?: string; actor?: string; about?: string; sort?: string; page?: string }>;
}) {
  const { genre, year, actor, about, sort, page } = await searchParams;
  return (
    <CinemaRecordListPage
      type="series"
      genre={genre}
      year={year}
      actor={actor}
      about={about}
      sort={sort as SortOption | undefined}
      bgAudio
      page={Number(page) || 1}
    />
  );
}
