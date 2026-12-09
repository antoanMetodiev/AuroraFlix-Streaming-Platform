const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p";

export type TmdbImageSize = "w154" | "w300" | "w342" | "w500" | "w780" | "w1280" | "original";

export function tmdbImage(path?: string | null, size: TmdbImageSize = "w780") {
  if (!path) return null;
  return path.startsWith("http") ? path : `${TMDB_IMAGE_BASE}/${size}${path}`;
}

/**
 * Movie list/search/details endpoints don't return a `movieId` field — only the
 * trending-movies endpoint does. Records are being backfilled with a real
 * `tmdbId` column, but until that finishes some rows still fall back to the
 * trailing number in `videoURL` (e.g. ".../embed/movie/1064213" -> "1064213").
 */
function extractIdFromVideoUrl(videoURL?: string | null): string | null {
  if (!videoURL) return null;
  const match = videoURL.match(/\/(\d+)$/);
  return match ? match[1] : null;
}

/** tmdbId is the source of truth once a record has it; movieId/videoURL are legacy fallbacks. */
export function getMovieId(movie: { movieId?: string | null; tmdbId?: string | null; videoURL?: string | null }) {
  return movie.tmdbId ?? movie.movieId ?? extractIdFromVideoUrl(movie.videoURL) ?? "";
}

/**
 * Built from the English title (`originalTitle` when the record came back
 * translated), so a movie's URL is the same in every language.
 */
export function getMovieSlug(movie: {
  title: string;
  originalTitle?: string | null;
  movieId?: string | null;
  tmdbId?: string | null;
  videoURL?: string | null;
}) {
  return `${encodeURIComponent(movie.originalTitle ?? movie.title)}-${getMovieId(movie)}`;
}

/**
 * The id at the end of a catalog URL segment, letters and digits only.
 * "100% Wolf-520946" (an already-decoded "%") must not throw, and an encoded
 * query in the path ("…-559562%3F__lc%3Dbg%26", Sentry BACKEND-6/7) must not
 * reach the services as part of the id.
 */
export function cleanCatalogId(raw: string): string {
  let s = raw;
  try {
    s = decodeURIComponent(raw);
  } catch {
    // a lone "%" in an already-decoded title
  }
  return s.match(/^[A-Za-z0-9]+/)?.[0] ?? "";
}

export function parseMovieIdFromSlug(slug: string) {
  let s = slug;
  try {
    s = decodeURIComponent(slug);
  } catch {
    // "100% Wolf-520946": already decoded
  }
  const parts = s.split("-");
  return cleanCatalogId(parts[parts.length - 1] ?? "");
}
