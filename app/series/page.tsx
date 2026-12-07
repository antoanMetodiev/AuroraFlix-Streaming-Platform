import type { Metadata } from "next";
import { CinemaRecordListPage } from "@/components/movies/cinema-record-list-page";
import type { SortOption } from "@/lib/api";
import { listingMetadata } from "@/lib/seo";
import { isSubtitleFilter } from "@/lib/subtitle-source";
import { isTopNetwork } from "@/lib/networks";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ genre?: string; year?: string; actor?: string; about?: string; network?: string; sort?: string; audio?: string; page?: string }>;
}): Promise<Metadata> {
  const { genre, year, actor, about, network, sort, audio, page } = await searchParams;
  return listingMetadata({ type: "series", page, bgAudio: audio === "bg", genre, filtered: Boolean(about || year || actor || network || sort || (genre && audio !== "bg")) });
}

export default async function SeriesPage({
  searchParams,
}: {
  searchParams: Promise<{ genre?: string; year?: string; actor?: string; about?: string; network?: string; sort?: string; audio?: string; page?: string; subs?: string }>;
}) {
  const { genre, year, actor, about, network, sort, audio, page, subs } = await searchParams;
  return (
    <CinemaRecordListPage
      type="series"
      genre={genre}
      year={year}
      actor={actor}
      about={about}
      network={isTopNetwork(network) ? network : undefined}
      sort={sort as SortOption | undefined}
      bgAudio={audio === "bg"}
      page={Number(page) || 1}
      subs={isSubtitleFilter(subs) ? subs : undefined}
    />
  );
}
