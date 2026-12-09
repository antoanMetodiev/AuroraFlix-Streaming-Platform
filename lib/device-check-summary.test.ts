/**
 * Device check (scripts/device-check/run.mjs): only Mac Safari problems are an
 * alarm (fail the run → GitHub email); iPhone simulator rows are warnings.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { summarize } from "../scripts/device-check/run.mjs";

const mac = (problems: string[]) => ({ device: "mac-1440", os: "macOS 15.6 · Safari 26.0", driver: "safaridriver", pages: [{ page: "home", problems }] });
const phone = (extra: object) => ({ device: "iPhone 17 Pro Max", os: "iOS 26.2", driver: "safaridriver", pages: [], ...extra });

describe("device check summary", () => {
  it("a phone skipped for time is neither a problem nor an alarm", () => {
    const s = summarize({ base: "x", runs: [mac([]), { device: "iPhone SE (3rd generation)", os: "iOS 26.2", skipped: "time budget used" }] });
    assert.equal(s.bad, 0);
    assert.match(s.markdown, /⏭️ time budget used/);
  });

  it("all fine: no alarm", () => {
    const s = summarize({ base: "x", runs: [mac([]), phone({})] });
    assert.equal(s.bad, 0);
    assert.equal(s.alarm, 0);
  });

  it("a flaky iPhone simulator is a warning, not an alarm", () => {
    const s = summarize({ base: "x", runs: [mac([]), phone({ error: "The operation was aborted due to timeout" })] });
    assert.equal(s.bad, 1);
    assert.equal(s.alarm, 0);
    assert.match(s.markdown, /⚠️ ERROR/);
  });

  it("a Mac Safari layout problem is an alarm", () => {
    const s = summarize({ base: "x", runs: [mac(["horizontal overflow: page is 1500px wide, screen 1440px"])] });
    assert.equal(s.alarm, 1);
    assert.match(s.markdown, /❌ home: horizontal overflow/);
  });
});
