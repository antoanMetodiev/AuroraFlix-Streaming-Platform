/**
 * Details page: no layout-forcing or main-thread image decoding while it loads
 * (SectionNav, TitleAccent). Measured 2026-12-06: forced layouts on every
 * rescan and a ~57 ms poster decode during load stuttered the first scroll.
 *
 *   npm test
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("SectionNav", () => {
  const src = read("components/movies/details/section-nav.tsx");
  // Code only: the comments explain the measuring calls that were removed.
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

  it("finds its sections from the DOM tree, never by measuring them", () => {
    assert.match(src, /\.filter\(hasRenderedContent\)/);
    assert.doesNotMatch(code, /offsetHeight|offsetWidth|getBoundingClientRect/);
  });

  it("hasRenderedContent: an empty wrapper is not a stop", () => {
    const fn = new Function("el", "return el.firstElementChild !== null;");
    assert.match(src, /return el\.firstElementChild !== null;/);
    assert.equal(fn({ firstElementChild: null }), false);
    assert.equal(fn({ firstElementChild: {} }), true);
  });
});

describe("TitleAccent", () => {
  const src = read("components/movies/details/title-accent.tsx");

  it("waits for idle time, decodes off the main thread and samples a shrunk bitmap", () => {
    assert.match(src, /requestIdleCallback/);
    assert.match(src, /await image\.decode\(\)/);
    assert.match(src, /createImageBitmap\(image, \{ resizeWidth: SAMPLE_WIDTH, resizeHeight: SAMPLE_HEIGHT/);
    assert.doesNotMatch(src, /image\.onload/);
  });

  it("cleans up: cancels the idle callback and drops its style on leaving", () => {
    assert.match(src, /cancelIdle\(\);\s*style\.remove\(\);/);
  });
});

describe("EpisodeCard without a still", () => {
  const card = read("components/movies/details/episode-card.tsx");
  const section = read("components/movies/details/series-watch-section.tsx");

  it("shows the series backdrop (dimmed) and the episode number instead of an empty box", () => {
    assert.match(card, /const fallback = poster \? null : tmdbImage\(fallbackImage, "w780"\)/);
    assert.match(card, /\{!poster && \(\s*<div data-episode-fallback/);
    assert.match(card, /\{episode\.episodeNumber\}/);
    assert.match(section, /fallbackImage=\{record\.backgroundImg_URL \?\? record\.posterImgURL\}/);
  });
});
