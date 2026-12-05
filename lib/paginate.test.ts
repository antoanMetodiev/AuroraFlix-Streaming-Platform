/**
 * lib/paginate — the actor page's filmography is paged 20 a page in place.
 *
 *   npm test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clampPage, pageCount, pageItems } from "./paginate.ts";

const works = Array.from({ length: 63 }, (_, i) => i + 1);

describe("paginate", () => {
  it("63 titles make 4 pages of 20", () => {
    assert.equal(pageCount(63, 20), 4);
    assert.deepEqual(pageItems(works, 1, 20), works.slice(0, 20));
    assert.deepEqual(pageItems(works, 4, 20), [61, 62, 63]);
  });

  it("20 or fewer titles are one page (no pager)", () => {
    assert.equal(pageCount(20, 20), 1);
    assert.equal(pageCount(5, 20), 1);
    assert.equal(pageCount(0, 20), 1);
  });

  it("a page past the end (the list shrank after a search) shows the last one", () => {
    assert.equal(clampPage(9, 63, 20), 4);
    assert.deepEqual(pageItems(works.slice(0, 25), 3, 20), [21, 22, 23, 24, 25]);
  });

  it("nonsense pages fall back to the first", () => {
    assert.equal(clampPage(0, 63, 20), 1);
    assert.equal(clampPage(-2, 63, 20), 1);
    assert.equal(clampPage(Number.NaN, 63, 20), 1);
  });
});
