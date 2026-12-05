import { DetailsBackground, detailsBackgroundPath } from "@/components/movies/details/details-background";
import { Suspense } from "react";
import { DetailsHeader } from "@/components/movies/details/details-header";
import { FactsSection } from "@/components/movies/details/facts-section";
import { TrailerSection } from "@/components/movies/details/trailer-section";
import { PlayerSection } from "@/components/movies/details/player-section";
import { SeriesWatchSection } from "@/components/movies/details/series-watch-section";
import { SimilarTitlesSection } from "@/components/movies/details/similar-titles-section";
import { WatchGuideSection } from "@/components/movies/details/watch-guide-section";
import { TrackLastViewed } from "@/components/movies/details/track-last-viewed";
import { ScrollToTopOnEnter } from "@/components/movies/details/scroll-to-top-on-enter";
import { NavSection } from "@/components/movies/details/nav-section";
import { SectionNav } from "@/components/movies/details/section-nav";
import { AdminTakedown } from "@/components/movies/details/admin-takedown";
import {
  LazyCastSection,
  LazyImageGallery,
  LazyCommentsSection,
} from "@/components/movies/details/lazy-sections";

import { tmdbImage } from "@/lib/tmdb";
import { getImagesByType } from "@/lib/images";

import type { Movie } from "@/types/movie";
import type { Series } from "@/types/series";

export function CinemaRecordDetailsPage({
  record,
  type,
}: {
  record: Movie | Series;
  type: "movie" | "series";
}) {
  const stills = getImagesByType(record.imagesList, "BACKDROP");

  return (
    // -mt-16 lifts the whole page (banner first) up under the floating header.
    // overflow-x-clip, not -hidden: "hidden" made this box a scroll container
    // of its own (overflow-y turns auto), which drew a second, 11px scrollbar
    // inside the page and squeezed the banner once scrollbars were visible.
    <div className="relative isolate -mt-16 flex-1 w-full overflow-x-clip">
      <ScrollToTopOnEnter recordKey={`${type}:${record.tmdbId ?? record.id}`} />
      <DetailsBackground record={record} />

      <TrackLastViewed
        record={record}
        type={type}
      />

      <SectionNav />

      <article className="relative">
        <NavSection id="overview" label="sections.overview">
          <DetailsHeader
            record={record}
            type={type}
          />
        </NavSection>

        {/* Admin only: take the title down on a copyright request (see /dmca). */}
        <AdminTakedown type={type} tmdbId={record.tmdbId} title={record.title} />

        {/* Streams in on its own, so the rest of the page doesn't wait for it. */}
        <NavSection id="info" label="facts.title">
          <Suspense fallback={null}>
            <FactsSection type={type} tmdbId={record.tmdbId} />
          </Suspense>
          {/* Our own text about the title, for search engines and people alike. */}
          <WatchGuideSection record={record} type={type} />
        </NavSection>

        {record.trailerURL && (
          <NavSection id="trailer" label="sections.trailer">
            <TrailerSection
              trailerURL={
                record.trailerURL
              }
            />
          </NavSection>
        )}

        <NavSection id="cast" label="sections.cast">
          <LazyCastSection
            cast={record.castList ?? []}
            backgroundImgUrl={
              // The actor page reuses this page's background.
              detailsBackgroundPath(record)
            }
          />
        </NavSection>

        {stills.length > 0 && (
          <NavSection id="images" label="sections.backdrops">
            {/* Only the stills go to the browser — posters aren't shown. */}
            <LazyImageGallery images={stills} />
          </NavSection>
        )}

        {type === "series" ? (
          <NavSection id="watch" label="sections.episodes">
            <SeriesWatchSection
              record={record as Series}
            />
          </NavSection>
        ) : (
          record.videoURL && (
            <NavSection id="watch" label="sections.watch">
                <PlayerSection
                  videoUrl={
                    record.videoURL
                  }

                  title={
                    record.title
                  }

                  poster={tmdbImage(
                    record.backgroundImg_URL ??
                      record.posterImgURL,
                    "w1280"
                  )}
                />
            </NavSection>
          )
        )}

        {/* Streams in on its own, after the rest of the page. */}
        <NavSection id="similar" label="sections.similar">
          <Suspense fallback={null}>
            <SimilarTitlesSection record={record} type={type} />
          </Suspense>
        </NavSection>

        <NavSection id="comments" label="comments.title">
          <LazyCommentsSection
            recordId={record.id}
            type={type}
          />
        </NavSection>


      </article>
    </div>
  );
}