/**
 * Ids from catalog URLs (lib/tmdb.ts): Sentry BACKEND-6/7 (an encoded query
 * in the path became part of the id → movies-svc 500) and WEB-A/WEB-6
 * ("100% Wolf" → URIError in decodeURIComponent).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cleanCatalogId, parseMovieIdFromSlug } from "./tmdb.ts";

describe("parseMovieIdFromSlug", () => {
  it("reads the id of a normal slug", () => {
    assert.equal(parseMovieIdFromSlug("Alice%20in%20Wonderland-12155"), "12155");
    assert.equal(parseMovieIdFromSlug("Spider-Man-557"), "557");
  });

  it("drops an encoded query that ended up in the path", () => {
    assert.equal(parseMovieIdFromSlug("Some%20Movie-559562%3F__lc%3Dbg%26"), "559562");
    assert.equal(parseMovieIdFromSlug("Some Movie-340945?__lc=en&"), "340945");
  });

  it("never throws on a lone percent sign", () => {
    assert.equal(parseMovieIdFromSlug("100% Wolf-520946"), "520946");
    assert.equal(parseMovieIdFromSlug("100%25%20Wolf-520946"), "520946");
  });

  it("gives an empty id for garbage", () => {
    assert.equal(parseMovieIdFromSlug("%3F__lc"), "");
  });
});

describe("cleanCatalogId (series)", () => {
  it("keeps a plain id and cuts what follows it", () => {
    assert.equal(cleanCatalogId("210232"), "210232");
    assert.equal(cleanCatalogId("210232%3F__lc%3Den%26"), "210232");
    assert.equal(cleanCatalogId("210232?__lc=en&"), "210232");
    assert.equal(cleanCatalogId("21%"), "21");
  });
});
