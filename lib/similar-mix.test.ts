import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SIMILAR_TOTAL, mixSimilar } from "./similar-mix.ts";

const range = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);

describe("mixSimilar", () => {
  it("alternates movie, series, movie, … when both have plenty", () => {
    const mixed = mixSimilar(range("m", 20), range("s", 20));
    assert.equal(mixed.length, SIMILAR_TOTAL);
    assert.deepEqual(mixed.slice(0, 4).map((x) => x.record), ["m0", "s0", "m1", "s1"]);
    assert.equal(mixed.filter((x) => x.type === "movie").length, SIMILAR_TOTAL / 2);
  });

  it("fills the whole row with movies when there are no series (e.g. horror)", () => {
    const mixed = mixSimilar(range("m", 40), []);
    assert.equal(mixed.length, SIMILAR_TOTAL);
    assert.ok(mixed.every((x) => x.type === "movie"));
  });

  it("lets movies take over once the few series run out", () => {
    const mixed = mixSimilar(range("m", 40), range("s", 2));
    assert.deepEqual(mixed.slice(0, 6).map((x) => x.record), ["m0", "s0", "m1", "s1", "m2", "m3"]);
    assert.equal(mixed.length, SIMILAR_TOTAL);
  });

  it("returns what there is when the catalog is small, and nothing for nothing", () => {
    assert.equal(mixSimilar(range("m", 3), range("s", 1)).length, 4);
    assert.deepEqual(mixSimilar([], []), []);
  });

  it("never repeats a title", () => {
    const mixed = mixSimilar(range("m", 10), range("s", 10));
    assert.equal(new Set(mixed.map((x) => x.record)).size, mixed.length);
  });
});
