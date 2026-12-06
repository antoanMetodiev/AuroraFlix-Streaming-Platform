/**
 * lib/cache-tags — the tags each edge-cached read carries, which the catalog
 * services' database triggers purge (lumo-*-svc internal/cachepurge). If a
 * cached path got the wrong tag, a change would stay hidden for a whole TTL.
 *
 *   npm test
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { cacheTagHeader, cacheTags, isValidTag } from "./cache-tags.ts";

describe("cacheTags", () => {
  it("details and facts carry the title's own tag", () => {
    assert.deepEqual(cacheTags("/get-movie-details", { movieId: "438631", lang: "bg" }), ["m:438631", "movies-all"]);
    assert.deepEqual(cacheTags("get-movie-details", new URLSearchParams("movieId=438631")), ["m:438631", "movies-all"]);
    assert.deepEqual(cacheTags("/get-series-details", { id: "70523" }), ["s:70523", "series-all"]);
    assert.deepEqual(cacheTags("/get-movie-facts", { tmdbId: "438631" }), ["m:438631", "movies-all"]);
    assert.deepEqual(cacheTags("/get-series-facts", { tmdbId: "70523" }), ["s:70523", "series-all"]);
  });

  it("a details read without a numeric id falls back to the list tag (still purged)", () => {
    assert.deepEqual(cacheTags("/get-movie-details", { movieId: "abc" }), ["movies", "movies-all"]);
    assert.deepEqual(cacheTags("/get-series-details", {}), ["series", "series-all"]);
  });

  it("lists, search, trending and counts carry the catalog tag", () => {
    for (const path of ["/get-trending-movies", "/discover-movies", "/discover-movies-count", "/get-movies-by-title", "/get-searched-movies-count", "get-movie-titles", "search-movies-matching-results/dune"]) {
      assert.deepEqual(cacheTags(path), ["movies", "movies-all"], path);
    }
    for (const path of ["/get-trending-series", "/discover-series", "/discover-series-count", "/get-series-by-title", "/get-searched-series-count", "get-series-titles", "search-series-matching-results/dark"]) {
      assert.deepEqual(cacheTags(path), ["series", "series-all"], path);
    }
  });

  it("an actor page and filmography carry that actor's own tag", () => {
    assert.deepEqual(cacheTags("/actor/nm3918035"), ["a:nm3918035", "actors-all"]);
    assert.deepEqual(cacheTags("/actor/latest-works/nm3918035"), ["a:nm3918035", "actors-all"]);
    assert.deepEqual(cacheTags("actor/nm1"), ["a:nm1", "actors-all"]);
    assert.deepEqual(cacheTags("actor/not-an-id"), ["actors", "actors-all"]);
  });

  it("actor suggestions carry the actors tag", () => {
    for (const path of ["suggest-movie-actors", "suggest-series-actors"]) {
      assert.deepEqual(cacheTags(path), ["actors", "actors-all"], path);
    }
  });

  it("an unknown path is still purgeable by either catalog", () => {
    assert.deepEqual(cacheTags("/something-new"), ["movies-all", "series-all"]);
  });

  it("every tag it hands out is one the purge endpoint accepts", () => {
    const samples = [cacheTags("/get-movie-details", { movieId: "1" }), cacheTags("/get-series-details", { id: "2" }), cacheTags("/discover-movies"), cacheTags("/actor/nm1"), cacheTags("/x")];
    for (const tag of samples.flat()) assert.ok(isValidTag(tag), tag);
  });

  it("header is comma separated", () => {
    assert.equal(cacheTagHeader(["m:1", "movies-all"]), "m:1,movies-all");
  });
});

describe("isValidTag", () => {
  it("accepts exactly the tags the database triggers send", () => {
    for (const tag of ["m:1", "s:70523", "a:nm3918035", "movies", "series", "movies-all", "series-all", "actors", "actors-all"]) assert.ok(isValidTag(tag), tag);
  });
  it("rejects anything else", () => {
    for (const tag of ["", "m:", "m:abc", "x:1", "Movies", "movies,series", "*", "m:1 ", 1, null, "m:1234567890123", "a:1", "a:nm", "a:tt123", "a:nm1x"]) assert.ok(!isValidTag(tag), String(tag));
  });
});

// Contract: every read lib/api.ts and app/api/backend keep in the edge cache
// lands in a real tag, not the catch-all.
describe("every cached path is tagged", () => {
  it("lib/api.ts cacheTtl calls", () => {
    const source = readFileSync(new URL("./api.ts", import.meta.url), "utf8");
    const cached = [...source.matchAll(/getJson<[^>]+>\(\s*[`"]([^`"$?]+)/g)].map((m) => m[1]);
    assert.ok(cached.length >= 10, `found ${cached.length} getJson calls`);
    for (const path of cached) {
      assert.notDeepEqual(cacheTags(path, { movieId: "1", id: "1", tmdbId: "1" }), ["movies-all", "series-all"], `${path} has no specific tag`);
    }
  });

  it("app/api/backend CACHEABLE paths", () => {
    for (const path of ["search-movies-matching-results/x", "search-series-matching-results/x", "suggest-movie-actors", "suggest-series-actors", "get-movie-details", "get-series-details", "get-movie-titles", "get-series-titles", "actor/nm1", "actor/latest-works/nm1"]) {
      assert.notDeepEqual(cacheTags(path, { movieId: "1", id: "1" }), ["movies-all", "series-all"], path);
    }
  });

  // Needs the sibling repo lumo-movies-svc (the local AuroraStream checkout);
  // CI checks out only this repo, so it is skipped there.
  const goTriggers = new URL("../../lumo-movies-svc/internal/cachepurge/triggers.go", import.meta.url);
  it("the Go triggers' tag names match", { skip: !existsSync(goTriggers) && "lumo-movies-svc is not checked out next to my-app" }, () => {
    const go = readFileSync(goTriggers, "utf8");
    for (const name of ["'movies'", "'series'", "'actors'", "kind || ':' || tmdb", "('a:' || imdb)"]) assert.ok(go.includes(name), `triggers.go lacks ${name}`);
    const batcher = readFileSync(new URL("../../lumo-movies-svc/internal/cachepurge/batcher.go", import.meta.url), "utf8");
    for (const name of ['"movies-all"', '"series-all"', '"actors-all"']) assert.ok(batcher.includes(name), `batcher.go lacks ${name}`);
  });
});
