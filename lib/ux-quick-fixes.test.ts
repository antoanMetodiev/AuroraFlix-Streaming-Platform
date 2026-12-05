import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { dictionary } from "./i18n/dictionary.ts";

// UI-UX.md §8 (2026-12-05): small fixes that are easy to undo by accident.
const read = (path: string) => readFileSync(path, "utf8");

describe("player 1 (EmbedMaster) server tip", () => {
  const player = read("components/movies/details/player-section.tsx");

  it("is a lasting note under the player while EmbedMaster is picked, not only the 15 s hint", () => {
    assert.match(player, /function ServerTip\(\)/);
    assert.match(player, /activePlayer === BEST_QUALITY_PLAYER && player5Url && !isBigView && <ServerTip \/>/);
    assert.match(player, /const BEST_QUALITY_PLAYER: ProviderId = 5;/);
  });

  it("marks EmbedMaster as the best-quality player", () => {
    assert.match(player, /provider === BEST_QUALITY_PLAYER && \(/);
    assert.equal(dictionary["player.bestQuality"].bg, "Най-добро качество");
  });

  it("tells where the Server button is, in both languages", () => {
    assert.match(dictionary["player.serverTip"].bg, /„Сървър“ горе вляво/);
    assert.match(dictionary["player.serverTip"].en, /Server at the top left/);
  });

  it("splits the over-the-picture hint into two short steps on two lines", () => {
    for (const locale of ["bg", "en"] as const) {
      const lines = dictionary["player.manualSubsSteps"][locale].split("\n");
      assert.equal(lines.length, 2, locale);
      assert.match(lines[0], /^1\. /);
      assert.match(lines[1], /^2\. /);
    }
    assert.match(player, /whitespace-pre-line text-white\/75/);
  });
});

describe("details page", () => {
  it("has no hard-coded English 'Overview' heading", () => {
    const header = read("components/movies/details/details-header.tsx");
    assert.ok(!header.includes(">Overview<"));
    assert.match(header, /translate\("details\.overview", locale\)/);
    assert.equal(dictionary["details.overview"].bg, "Описание");
  });
});

describe("search", () => {
  it("puts the cursor in the field when the nav search opens", () => {
    assert.match(read("components/layout/nav-search.tsx"), /<SearchBox[^>]*focused=\{isOpen\}/);
    const box = read("components/movies/search-box.tsx");
    assert.match(box, /if \(focused\) inputRef\.current\?\.focus\(\{ preventScroll: true \}\)/);
    assert.match(box, /ref=\{inputRef\}/);
  });
});

describe("Android app link", () => {
  it("is hidden on iPhone / iPad with CSS only (no header jump after hydration)", () => {
    const nav = read("components/layout/navigation.tsx");
    const hidden = nav.match(/\[@supports\(-webkit-touch-callout:none\)\]:hidden/g) ?? [];
    assert.equal(hidden.length, 2, "both the header icon and the menu entry");
  });
});
