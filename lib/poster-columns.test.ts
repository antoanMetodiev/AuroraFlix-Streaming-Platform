/**
 * lib/poster-columns — the homepage "Trending" poster columns.
 *
 *   npm test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { toPosterColumns } from "./poster-columns.ts";

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe("toPosterColumns", () => {
  it("top 5 in 3 columns: no column is one title repeated", () => {
    const columns = toPosterColumns(range(5), 3, 4);
    assert.equal(columns.length, 3);
    for (const column of columns) {
      assert.equal(new Set(column).size, 5, JSON.stringify(column));
      assert.ok(column.length >= 4);
      for (let i = 1; i < column.length; i++) assert.notEqual(column[i], column[i - 1], "same poster twice in a row");
    }
  });

  it("columns start at different titles, so side by side they differ", () => {
    for (const [n, count] of [[5, 3], [5, 2], [3, 3], [7, 3], [11, 3]]) {
      const columns = toPosterColumns(range(n), count, 4);
      for (let row = 0; row < 4; row++) {
        const across = columns.map((column) => column[row]);
        assert.equal(new Set(across).size, across.length, `n=${n} row ${row}: ${across}`);
      }
    }
  });

  it("a long list is split round-robin, each title once", () => {
    const columns = toPosterColumns(range(12), 3, 4);
    assert.deepEqual(columns, [[1, 4, 7, 10], [2, 5, 8, 11], [3, 6, 9, 12]]);
  });

  it("fewer titles than columns: fewer columns", () => {
    assert.equal(toPosterColumns(range(2), 3, 4).length, 2);
    assert.deepEqual(toPosterColumns([], 3, 4), []);
  });
});
