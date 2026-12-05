/**
 * lib/brand-chips — the brand colors of the official-page / social chips on
 * movie, series and actor details. Every brand must fill with its own color
 * on hover, and the homepage chip stays the site's plain white.
 *
 *   npm test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BRAND_CHIP, CHIP_BASE, type ChipBrand } from "./brand-chips.ts";

const BRAND_HEX: Record<Exclude<ChipBrand, "homepage" | "x">, string> = {
  imdb: "#F5C518",
  facebook: "#1877F2",
  instagram: "#DD2A7B",
  tiktok: "#FE2C55",
  youtube: "#FF0000",
};

describe("BRAND_CHIP", () => {
  it("has a style for every brand", () => {
    assert.deepEqual(Object.keys(BRAND_CHIP).sort(), ["facebook", "homepage", "imdb", "instagram", "tiktok", "x", "youtube"]);
  });

  for (const [brand, hex] of Object.entries(BRAND_HEX)) {
    it(`${brand} is tinted with ${hex} and lights up in it on hover`, () => {
      const { chip } = BRAND_CHIP[brand as ChipBrand];
      assert.ok(chip.includes(`border-[${hex}]/`), "brand border at rest");
      assert.ok(chip.includes(`hover:shadow-[0_8px_24px_-8px_${hex}]`), "brand glow on hover");
      assert.ok(chip.includes(`hover:bg-[${hex}]`) || chip.includes("hover:bg-gradient-to-tr"), "fills on hover");
    });
  }

  it("every colored icon turns readable on the filled hover", () => {
    for (const brand of ["imdb", "facebook", "instagram", "x", "youtube"] as const) {
      assert.match(BRAND_CHIP[brand].icon, /group-hover\/chip:text-(black|white)/);
    }
  });

  it("homepage and X stay white (no brand color of their own on black)", () => {
    assert.match(BRAND_CHIP.homepage.chip, /hover:bg-white/);
    assert.match(BRAND_CHIP.x.chip, /hover:bg-white/);
  });

  it("the shared base carries the hover group the icons react to", () => {
    assert.match(CHIP_BASE, /group\/chip/);
    assert.match(CHIP_BASE, /rounded-full/);
  });
});
