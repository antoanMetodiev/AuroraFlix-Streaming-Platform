import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { blurThumb, SeenImages } from "./image-reveal.ts";

describe("blurThumb", () => {
  it("takes TMDB's smallest size of the same picture", () => {
    assert.equal(blurThumb("https://image.tmdb.org/t/p/w500/abc.jpg"), "https://image.tmdb.org/t/p/w92/abc.jpg");
    assert.equal(blurThumb("https://image.tmdb.org/t/p/original/x/y.png"), "https://image.tmdb.org/t/p/w92/x/y.png");
  });

  it("has nothing for other hosts or no picture", () => {
    assert.equal(blurThumb("https://res.cloudinary.com/a/b.jpg"), null);
    assert.equal(blurThumb("/logo.webp"), null);
    assert.equal(blurThumb(undefined), null);
  });
});

describe("SeenImages", () => {
  const memoryStorage = () => {
    const data = new Map<string, string>();
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  };

  it("remembers what was shown, also across a reload", () => {
    const storage = memoryStorage();
    const seen = new SeenImages(10, storage);
    seen.add("a");
    assert.ok(seen.has("a"));
    assert.ok(!seen.has("b"));
    assert.ok(new SeenImages(10, storage).has("a"));
  });

  it("drops the oldest past the cap", () => {
    const seen = new SeenImages(2, memoryStorage());
    seen.add("a");
    seen.add("b");
    seen.add("c");
    assert.ok(!seen.has("a"));
    assert.ok(seen.has("b") && seen.has("c"));
  });

  it("survives broken or blocked storage", () => {
    const broken = { getItem: () => "{not json", setItem: () => { throw new Error("quota"); } };
    const seen = new SeenImages(5, broken);
    seen.add("a");
    assert.ok(seen.has("a"));
  });
});
