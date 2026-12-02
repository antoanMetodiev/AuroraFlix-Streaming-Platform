import type { Metadata } from "next";
import { CinemaRecordListPage } from "@/components/movies/cinema-record-list-page";
import type { SortOption } from "@/lib/api";
import { listingMetadata } from "@/lib/seo";
import { isTopNetwork } from "@/lib/networks";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ genre?: string; year?: string; actor?: string; network?: string; sort?: string; audio?: string; page?: string }>;
}): Promise<Metadata> {
  const { genre, year, actor, network, sort, audio, page } = await searchParams;
  return listingMetadata({ type: "series", page, bgAudio: audio === "bg", genre, filtered: Boolean(year || actor || network || sort || (genre && audio !== "bg")) });
}

export default async function SeriesPage({
  searchParams,
}: {
  searchParams: Promise<{ genre?: string; year?: string; actor?: string; network?: string; sort?: string; audio?: string; page?: string; subs?: string }>;
}) {
  const { genre, year, actor, network, sort, audio, page, subs } = await searchParams;
  return (
    <CinemaRecordListPage
      type="series"
      genre={genre}
      year={year}
      actor={actor}
      network={isTopNetwork(network) ? network : undefined}
      sort={sort as SortOption | undefined}
      bgAudio={audio === "bg"}
      page={Number(page) || 1}
      subs={subs === "machine" || subs === "provider" || subs === "cam" ? subs : undefined}
    />
  );
}
