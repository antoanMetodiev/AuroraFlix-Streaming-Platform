/**
 * Features that are built but not shown yet. No imports: the node test
 * runner loads it as it is.
 */

/**
 * Search by description (?about=) in the /movies and /series filters. Off
 * while movies-svc / series-svc embed the catalog for the first time
 * (2026-12-06, several hours): until then the results are incomplete and a
 * search waits behind the indexing. A link with ?about= still works.
 */
export const ABOUT_SEARCH_ENABLED = false;
