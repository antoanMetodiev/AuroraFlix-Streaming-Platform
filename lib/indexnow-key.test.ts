import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

// IndexNow (Bing, Yandex, …): movies-svc and series-svc submit every new
// title page, and the search engines check ownership by fetching
// https://auroraflix.cloud/<key>.txt, which must contain exactly the key.
// The key is the `Key` constant in lumo-*-svc/internal/indexnow; it is
// public by design, not a secret.
const KEY = "c10fc203908ef1519d247adf9363955e";

describe("IndexNow key file", () => {
  it("is served from public/ and holds exactly its own name", () => {
    assert.equal(readFileSync(`public/${KEY}.txt`, "utf8"), KEY);
  });

  it("is the only key file (a second one would be a stale key)", () => {
    const keys = readdirSync("public").filter((name) => /^[0-9a-f]{32}\.txt$/.test(name));
    assert.deepEqual(keys, [`${KEY}.txt`]);
  });
});
