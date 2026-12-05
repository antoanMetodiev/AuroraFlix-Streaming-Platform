/**
 * How many cards the details page's "Similar titles" shows. Every card is a
 * real link, and those links are how search engines reach the rest of the
 * catalog from a title page (more of them = deeper crawling).
 */
export const SIMILAR_TOTAL = 18;

/**
 * Movies and series alternate (movie first) while both have some; when one
 * runs out the other fills the rest, up to `total`. Many genres have no series
 * at all (TMDB's TV genres have no Horror or Thriller), so a horror film still
 * gets a full row of similar films.
 */
export function mixSimilar<M, S>(movies: M[], series: S[], total = SIMILAR_TOTAL): { record: M | S; type: "movie" | "series" }[] {
  const out: { record: M | S; type: "movie" | "series" }[] = [];
  let m = 0;
  let s = 0;
  while (out.length < total && (m < movies.length || s < series.length)) {
    const takeMovie = m < movies.length && (s >= series.length || m <= s);
    if (takeMovie) out.push({ record: movies[m++], type: "movie" });
    else out.push({ record: series[s++], type: "series" });
  }
  return out;
}
