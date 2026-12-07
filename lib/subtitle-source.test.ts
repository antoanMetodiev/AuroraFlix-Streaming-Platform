/**
 * lib/subtitle-source — the admin's reading of subtitle_text_url and the
 * "Субтитри" list filter values.
 *
 *   npm test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { describeSeriesSources, describeSubtitleSource, isSubtitleFilter, SUBTITLE_FILTERS } from "./subtitle-source.ts";

describe("describeSubtitleSource", () => {
  it("names the VM's own Opus-MT translation", () => {
    const info = describeSubtitleSource("machine-translation:local-opus/subdl/123");
    assert.equal(info?.kind, "machine");
    assert.equal(info?.short, "МП · Opus (VM)");
    assert.match(info?.label ?? "", /Opus-MT на Oracle VM \(от subdl #123\)/);
  });
  it("Claude, OpenSubtitles AI, CAM and providers stay as before", () => {
    assert.equal(describeSubtitleSource("machine-translation:llm-claude/opensubtitles/9")?.short, "МП · Claude");
    assert.equal(describeSubtitleSource("machine-translation:opensubtitles-ai/5")?.short, "МП · OS AI");
    assert.equal(describeSubtitleSource("cam:https://subs.sab.bz/x")?.kind, "cam");
    assert.equal(describeSubtitleSource("https://www.opensubtitles.com/x")?.short, "OpenSubtitles");
    assert.equal(describeSubtitleSource(null), null);
  });
});

describe("subtitle filters", () => {
  it("accepts the four admin filters, nothing else", () => {
    assert.deepEqual(SUBTITLE_FILTERS, ["machine", "local", "provider", "cam"]);
    for (const f of SUBTITLE_FILTERS) assert.ok(isSubtitleFilter(f), f);
    for (const f of ["", "all", "LOCAL", undefined, null, "machine-translation"]) assert.ok(!isSubtitleFilter(f), String(f));
  });
});

describe("describeSeriesSources", () => {
  it("sums episode kinds into a short badge", () => {
    assert.deepEqual(describeSeriesSources({ machine: 3, cam: 0, provider: 1 }), { short: "МП 3 · Дост. 1", kind: "machine" });
    assert.deepEqual(describeSeriesSources({ machine: 0, cam: 0, provider: 0 }), { short: "—", kind: "machine" });
  });
});
