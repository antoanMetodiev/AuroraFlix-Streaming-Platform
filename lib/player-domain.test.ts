/**
 * Player 1 is VidSrc on its main domain vidsrc.sh (vidsrc2.ru, an older
 * mirror of the same player, until 2026-12-06). The URL and the telemetry
 * origin must move together, or progress/resume stops being read.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { PLAYER_ORIGIN, extractTelemetry } from "./player-telemetry.ts";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("player 1 = vidsrc.sh", () => {
  const section = read("components/movies/details/player-section.tsx");

  it("the stored vidsrc.icu URL is rewritten to vidsrc.sh, with Bulgarian preselected", () => {
    const fn = section.match(/function toPlayableUrl[\s\S]*?\n\}/)![0];
    assert.match(fn, /"vidsrc\.icu",\s*"vidsrc\.sh"/);
    assert.match(fn, /ds_lang: DEFAULT_SUBTITLE_LANG/);
    assert.match(section, /const DEFAULT_SUBTITLE_LANG = "bg";/);
    assert.ok(!section.includes("\"vidsrc2.ru\""), "no code path may still build a vidsrc2.ru URL");
  });

  it("telemetry listens to the same origin", () => {
    assert.equal(PLAYER_ORIGIN[1], "https://vidsrc.sh");
    assert.deepEqual(
      extractTelemetry(1, { type: "PLAYER_EVENT", data: { player_status: "playing", player_progress: 12, player_duration: 100 } })?.currentTime,
      12,
    );
  });
});
