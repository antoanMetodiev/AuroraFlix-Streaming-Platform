import { Suspense } from "react";
import { AutoOrderNotice } from "@/components/movies/auto-order-notice";
import { DiscoverFilters } from "@/components/movies/discover-filters";
import { ListBackground } from "@/components/movies/list-background";
import { BlurredPageBackdrop } from "@/components/movies/details/details-background";
import { CinemaRecordGrid } from "@/components/movies/cinema-record-grid";
import { ListPageHeading } from "@/components/movies/list-page-heading";
import { PaginationControls } from "@/components/movies/pagination-controls";
import { Loader } from "@/components/ui/loader";
import {
  getMovieYears,
  getMoviesDiscover,
  getMoviesDiscoverCount,
  getSeriesDiscover,
  getSeriesDiscoverCount,
  getSeriesYears,
  searchMovies,
  searchSeries,
  type SortOption,
} from "@/lib/api";
import { AdminSubtitleResults } from "@/components/movies/admin-subtitle-results";
import type { SubtitleSourceFilter } from "@/lib/subtitle-source";
import type { Movie } from "@/types/movie";
import type { Series } from "@/types/series";

const PAGE_SIZE = 30;

export async function CinemaRecordListPage({
  type,
  genre,
  year,
  actor,
  about,
  network,
  sort,
  bgAudio,
  searchTitle,
  page,
  subs,
}: {
  type: "movie" | "series";
  /** Admin only (the list checks): titles whose subtitles are of this kind. */
  subs?: SubtitleSourceFilter;
  genre?: string;
  year?: string;
  actor?: string;
  /** Search by description (?about=…): ranked by meaning, see lib/api.ts. */
  about?: string;
  /** Series only: one of the top networks (?network=Netflix). */
  network?: string;
  sort?: SortOption;
  /** Just the ones with a Bulgarian dub — the /movies/bg-audio, /series/bg-audio pages. */
  bgAudio?: boolean;
  searchTitle?: string;
  page: number;
}) {
  const currentPage = Number.isFinite(page) && page > 0 ? page : 1;
  const listType = type === "movie" ? "movies" : "series";
  // The year filter offers only years that have titles (edge-cached, purged with the catalog).
  const years = searchTitle ? [] : await (type === "movie" ? getMovieYears() : getSeriesYears());

  return (
    <div className="relative isolate flex flex-1 w-full flex-col overflow-x-clip">
      <ListBackground />

      {/*
       * flex-col so a short result set (few/no matches) still pins the footer
       * to the viewport bottom instead of leaving flex-1's slack trail
       * as dead space below it — the pre-footer content grows via flex-1 to
       * fill that slack instead.
       */}
      <article className="relative flex flex-1 flex-col">
        <div className="flex-1">
          {/* Title search stays its own separate, unfiltered flow — no discover filters shown there. */}
          {!searchTitle && <DiscoverFilters type={listType} years={years} genre={genre} year={year} actor={actor} about={about} network={network} sort={sort} bgAudio={bgAudio} subs={subs} />}

          {/*
           * Keyed by every param that changes the result set, so React treats a
           * filter/search/page change as a fresh subtree — the fallback below
           * shows again on each navigation instead of leaving stale results up.
           * The header and filters above are outside this boundary, so they
           * never disappear or flash — only the results area clears to a spinner.
           */}
          {subs ? (
            <AdminSubtitleResults type={type} kind={subs} page={currentPage} />
          ) : (
          <Suspense
            key={`${type}-${genre ?? ""}-${year ?? ""}-${actor ?? ""}-${about ?? ""}-${network ?? ""}-${sort ?? ""}-${bgAudio ? "bg" : ""}-${searchTitle ?? ""}-${currentPage}`}
            // Screen-high with the spinner near the top: the genre links and
            // footer below stay off screen, so nothing jumps when the results land.
            fallback={<Loader className="min-h-[100svh] justify-start! pt-[18vh]!" />}
          >
            <CinemaRecordResults type={type} genre={genre} year={year} actor={actor} about={about} network={network} sort={sort} bgAudio={bgAudio} searchTitle={searchTitle} page={currentPage} />
          </Suspense>
          )}
        </div>


      </article>
    </div>
  );
}

async function CinemaRecordResults({
  type,
  genre,
  year,
  actor,
  about,
  network,
  sort,
  bgAudio,
  searchTitle,
  page,
}: {
  type: "movie" | "series";
  genre?: string;
  year?: string;
  actor?: string;
  about?: string;
  network?: string;
  sort?: SortOption;
  bgAudio?: boolean;
  searchTitle?: string;
  page: number;
}) {
  let records: (Movie | Series)[];
  let totalPages: number;
  if (searchTitle) {
    // The search endpoint returns every match in one call, so pagination is
    // applied in-memory here instead of round-tripping to the backend again.
    const allMatches = type === "movie" ? await searchMovies(searchTitle) : await searchSeries(searchTitle);
    records = allMatches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    totalPages = Math.max(1, Math.ceil(allMatches.length / PAGE_SIZE));
  } else {
    const filters = { genre, year, actor, about, network, sort, bgAudio };
    const [pageRecords, count] =
      type === "movie"
        ? await Promise.all([getMoviesDiscover(filters, page), getMoviesDiscoverCount(filters)])
        : await Promise.all([getSeriesDiscover(filters, page), getSeriesDiscoverCount(filters)]);
    records = pageRecords;
    totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  }

  const basePath = searchTitle
    ? `/${type === "movie" ? "movies" : "series"}/search/${encodeURIComponent(searchTitle)}`
    : bgAudio
      ? `/${type === "movie" ? "movies" : "series"}/bg-audio`
      : `/${type === "movie" ? "movies" : "series"}`;

  const filterQuery = new URLSearchParams();
  if (!searchTitle) {
    if (genre) filterQuery.set("genre", genre);
    if (year) filterQuery.set("year", year);
    if (actor) filterQuery.set("actor", actor);
    if (about) filterQuery.set("about", about);
    if (network) filterQuery.set("network", network);
    if (sort && sort !== "newest") filterQuery.set("sort", sort);
  }

  return (
    <>
      {/* Same blurred-poster page background as the Watchlist: the first
          title on this page. Painted over ListBackground, which stays as
          the fallback while results stream in or when nothing matches. */}
      <BlurredPageBackdrop path={records.find((record) => record.posterImgURL)?.posterImgURL} />

      <ListPageHeading type={type} genre={genre} searchTitle={searchTitle} bgAudio={bgAudio} />

      {/* A title search with no match orders it right away instead of a dead end. */}
      {searchTitle && records.length === 0 && page === 1 ? (
        <AutoOrderNotice type={type} query={searchTitle} />
      ) : (
        <CinemaRecordGrid records={records} type={type} aboveFold />
      )}
      <PaginationControls currentPage={page} totalPages={totalPages} basePath={basePath} extraQuery={filterQuery.toString()} />
    </>
  );
}
