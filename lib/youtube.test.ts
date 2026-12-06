/**
 * lib/youtube — trailer links to id / thumbnail / embed, and the trailer
 * section loading YouTube's player only on click.
 *
 *   npm test
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { isYoutubePlaceholder, youtubeEmbedUrl, youtubeId, youtubeThumbnail } from "./youtube.ts";

describe("youtubeId", () => {
  it("reads every link shape we get from TMDB and others", () => {
    for (const url of [
      "https://www.youtube.com/watch?v=2ZW9QDB_PHA",
      "https://youtube.com/watch?v=2ZW9QDB_PHA&t=10s",
      "https://m.youtube.com/watch?v=2ZW9QDB_PHA",
      "https://youtu.be/2ZW9QDB_PHA",
      "https://www.youtube.com/embed/2ZW9QDB_PHA",
      "https://www.youtube-nocookie.com/embed/2ZW9QDB_PHA?rel=0",
      "https://www.youtube.com/shorts/2ZW9QDB_PHA",
    ]) assert.equal(youtubeId(url), "2ZW9QDB_PHA", url);
  });

  it("refuses anything else (no section rather than a broken one)", () => {
    for (const url of ["", "not a url", "https://vimeo.com/123456", "https://www.youtube.com/watch", "https://www.youtube.com/watch?v=<script>", "https://evil.com/watch?v=2ZW9QDB_PHA"])
      assert.equal(youtubeId(url), null, url);
  });
});

describe("isYoutubePlaceholder", () => {
  it("spots YouTube's 120×90 'no maxres' image, not real thumbnails or unloaded ones", () => {
    assert.equal(isYoutubePlaceholder(120), true);
    assert.equal(isYoutubePlaceholder(1280), false);
    assert.equal(isYoutubePlaceholder(480), false);
    assert.equal(isYoutubePlaceholder(0), false);
  });
});

describe("thumbnail and embed", () => {
  it("uses the sharp maxres thumbnail, hq as the fallback, and autoplays after the click", () => {
    assert.equal(youtubeThumbnail("abcDEF_123"), "https://i.ytimg.com/vi/abcDEF_123/maxresdefault.jpg");
    assert.equal(youtubeThumbnail("abcDEF_123", "hq"), "https://i.ytimg.com/vi/abcDEF_123/hqdefault.jpg");
    assert.equal(youtubeEmbedUrl("abcDEF_123"), "https://www.youtube.com/embed/abcDEF_123?autoplay=1&rel=0");
  });

  it("the trailer section renders the iframe only once playing", () => {
    const src = readFileSync(new URL("../components/movies/details/trailer-section.tsx", import.meta.url), "utf8");
    assert.match(src, /\{playing \? \(\s*<iframe/);
    assert.match(src, /onClick=\{\(\) => setPlaying\(true\)\}/);
    assert.doesNotMatch(src, /youtube\.com\/embed\/"\)/, "no eager embed URL built from the watch link");
  });
});
