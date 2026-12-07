import type { Metadata } from "next";
import { CinemaRecordListPage } from "@/components/movies/cinema-record-list-page";
import type { SortOption } from "@/lib/api";
import { listingMetadata } from "@/lib/seo";
import { isSubtitleFilter } from "@/lib/subtitle-source";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ genre?: string; year?: string; actor?: string; about?: string; sort?: string; audio?: string; page?: string }>;
}): Promise<Metadata> {
  const { genre, year, actor, about, sort, audio, page } = await searchParams;
  return listingMetadata({ type: "movie", page, bgAudio: audio === "bg", genre, filtered: Boolean(about || year || actor || sort || (genre && audio !== "bg")) });
}

export default async function MoviesPage({
  searchParams,
}: {
  searchParams: Promise<{ genre?: string; year?: string; actor?: string; about?: string; sort?: string; audio?: string; page?: string; subs?: string }>;
}) {
  const { genre, year, actor, about, sort, audio, page, subs } = await searchParams;
  return (
    <CinemaRecordListPage
      type="movie"
      genre={genre}
      year={year}
      actor={actor}
      about={about}
      sort={sort as SortOption | undefined}
      bgAudio={audio === "bg"}
      page={Number(page) || 1}
      subs={isSubtitleFilter(subs) ? subs : undefined}
    />
  );
}
