import type { Metadata } from "next";
import { CinemaRecordListPage } from "@/components/movies/cinema-record-list-page";
import type { SortOption } from "@/lib/api";
import { listingMetadata } from "@/lib/seo";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ genre?: string; year?: string; actor?: string; sort?: string; audio?: string; page?: string }>;
}): Promise<Metadata> {
  const { genre, year, actor, sort, audio, page } = await searchParams;
  return listingMetadata({ type: "movie", page, bgAudio: audio === "bg", genre, filtered: Boolean(year || actor || sort || (genre && audio !== "bg")) });
}

export default async function MoviesPage({
  searchParams,
}: {
  searchParams: Promise<{ genre?: string; year?: string; actor?: string; sort?: string; audio?: string; page?: string; subs?: string }>;
}) {
  const { genre, year, actor, sort, audio, page, subs } = await searchParams;
  return (
    <CinemaRecordListPage
      type="movie"
      genre={genre}
      year={year}
      actor={actor}
      sort={sort as SortOption | undefined}
      bgAudio={audio === "bg"}
      page={Number(page) || 1}
      subs={subs === "machine" || subs === "provider" || subs === "cam" ? subs : undefined}
    />
  );
}
