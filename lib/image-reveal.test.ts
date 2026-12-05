import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { INSTANT_MS, revealOnLoad } from "./image-reveal.ts";

describe("revealOnLoad", () => {
  it("an image that loaded before it came on screen just appears", () => {
    assert.equal(revealOnLoad(null, 5_000), "shown");
  });

  it("a cached image scrolled into view appears without a fade", () => {
    assert.equal(revealOnLoad(10_000, 10_000 + 15), "shown");
    assert.equal(revealOnLoad(10_000, 10_000 + INSTANT_MS - 1), "shown");
  });

  it("an image someone watched load fades in", () => {
    assert.equal(revealOnLoad(10_000, 10_000 + INSTANT_MS), "fading");
    assert.equal(revealOnLoad(10_000, 11_500), "fading");
  });
});
