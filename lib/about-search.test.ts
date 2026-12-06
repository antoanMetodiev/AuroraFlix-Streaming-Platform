/**
 * Search by description on /movies and /series (?about=…): the field, the
 * URL round trip and the API parameters.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("search by description", () => {
  const api = read("lib/api.ts");
  const filters = read("components/movies/discover-filters.tsx");
  const list = read("components/movies/cinema-record-list-page.tsx");

  it("cleanAbout: one space between words, at most 200 characters, empty = no filter", () => {
    const src = api.match(/export function cleanAbout[\s\S]*?\n\}/)![0];
    const body = src.slice(src.indexOf("{") + 1, src.lastIndexOf("}"));
    const clean = new Function("about", body) as (about?: string) => string | undefined;
    assert.equal(clean("  обир   в\n казино "), "обир в казино");
    assert.equal(clean("   "), undefined);
    assert.equal(clean(undefined), undefined);
    assert.equal(clean("я".repeat(300))!.length, 200);
  });

  it("sends ?about= to the discover list and count, movies and series", () => {
    assert.equal(api.match(/about: cleanAbout\(filters\.about\)/g)?.length, 3);
  });

  it("the filters have the field and keep about in the URL and a removable chip", () => {
    assert.match(filters, /data-about-search/);
    assert.match(filters, /if \(merged\.about\) params\.set\("about", merged\.about\);/);
    assert.match(filters, /label=\{`\$\{t\("filters\.about"\)\}: \$\{about\}`\}/);
    assert.match(filters, /<div className="mb-3 lg:max-w-2xl">\{aboutField\}<\/div>/);
  });

  it("the list page passes it to the results and keeps it across pages", () => {
    assert.match(list, /const filters = \{ genre, year, actor, about, network, sort, bgAudio \};/);
    assert.match(list, /if \(about\) filterQuery\.set\("about", about\);/);
    for (const page of ["app/movies/page.tsx", "app/series/page.tsx", "app/movies/bg-audio/page.tsx", "app/series/bg-audio/page.tsx"]) {
      assert.match(read(page), /about=\{about\}/, page);
    }
  });
});

describe("search by description: hidden until the catalog is embedded", () => {
  it("the field renders only with ABOUT_SEARCH_ENABLED", () => {
    assert.ok(read("components/movies/discover-filters.tsx").includes("{ABOUT_SEARCH_ENABLED && <div className=\"mb-3 lg:max-w-2xl\">{aboutField}</div>}"));
    assert.match(read("lib/features.ts"), /export const ABOUT_SEARCH_ENABLED = (true|false);/);
  });
});
