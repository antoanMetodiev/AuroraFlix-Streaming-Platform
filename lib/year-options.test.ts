import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { yearOptions } from "./year-options.ts";
import { cacheTags } from "./cache-tags.ts";

describe("yearOptions", () => {
  it("lists only the catalog's years, newest first", () => {
    assert.deepEqual(yearOptions(["2024", "2026", "1999"]), ["2026", "2024", "1999"]);
  });
  it("falls back to every year since 1950 when the list is empty", () => {
    const all = yearOptions([], undefined, new Date("2026-06-01"));
    assert.equal(all[0], "2026");
    assert.equal(all.at(-1), "1950");
    assert.equal(all.length, 77);
  });
  it("keeps the selected year even when the catalog has none", () => {
    assert.deepEqual(yearOptions(["2020", "2010"], "2015"), ["2020", "2015", "2010"]);
    assert.deepEqual(yearOptions(["2020"], "2020"), ["2020"]);
    assert.deepEqual(yearOptions(["2020"], "junk"), ["2020"]);
  });
});

describe("year filter wiring", () => {
  const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  it("the list page passes the catalog years to the filters", () => {
    const page = read("components/movies/cinema-record-list-page.tsx");
    assert.match(page, /getMovieYears\(\) : getSeriesYears\(\)/);
    assert.match(page, /<DiscoverFilters type=\{listType\} years=\{years\}/);
    assert.match(read("components/movies/discover-filters.tsx"), /filterYears\(years, year\)/);
  });
  it("the years endpoints are edge-cached under the catalog tags", () => {
    assert.deepEqual(cacheTags("get-movie-years"), ["movies", "movies-all"]);
    assert.deepEqual(cacheTags("get-series-years"), ["series", "series-all"]);
  });
});

describe("episode rating badge and empty cast", () => {
  const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  it("hides ★ 0.0", () => {
    const card = read("components/movies/details/episode-card.tsx");
    assert.match(card, /\{hasEpisodeRating\(episode\.tmdbRating\) && \(/);
    const fn = card.match(/export function hasEpisodeRating[\s\S]*?\n\}/)![0];
    const body = fn.slice(fn.indexOf("{") + 1, fn.lastIndexOf("}"));
    const has = new Function("rating", body) as (r: unknown) => boolean;
    for (const r of ["0", "0.0", 0, "", null, undefined, "abc"]) assert.equal(has(r), false, String(r));
    for (const r of ["7.4", 8, "0.1"]) assert.equal(has(r), true, String(r));
  });
  it("says there is no cast instead of rendering nothing", () => {
    const cast = read("components/movies/details/cast-section.tsx");
    assert.match(cast, /data-no-cast/);
    assert.match(cast, /t\("sections\.noCast"\)/);
    assert.doesNotMatch(cast, /if \(cast\.length === 0\) return null;/);
  });
});

describe("getMovieYears parsing", () => {
  it("keeps only 4-digit year strings", () => {
    const src = readFileSync(new URL("../lib/api.ts", import.meta.url), "utf8");
    assert.ok(src.includes(String.raw`/^\d{4}$/.test(y)`), "yearList must test /^\\d{4}$/");
  });
});

describe("auto order memory", () => {
  it("remembers an order only briefly, never for the whole session", () => {
    const src = readFileSync(new URL("../components/movies/auto-order-notice.tsx", import.meta.url), "utf8");
    assert.match(src, /export const ORDER_MEMORY_MS = 2 \* 60_000;/);
    assert.match(src, /now - at < ORDER_MEMORY_MS/);
  });
});
