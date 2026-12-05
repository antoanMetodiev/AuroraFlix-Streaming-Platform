/**
 * Guards for the 2026-12-05 speed pass (general-speed.md): things that, once
 * back, quietly cost Worker requests or layout shifts again.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path: string) => readFileSync(join(root, path), "utf8");

function sourceFiles(dir: string): string[] {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(join(root, path)).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("speed guards", () => {
  it("links prefetch on intent: nothing but components/ui/link imports next/link", () => {
    const offenders = ["app", "components", "lib"]
      .flatMap(sourceFiles)
      .filter((file) => file.replace(/\\/g, "/") !== "components/ui/link.tsx")
      .filter((file) => /from ["']next\/link["']/.test(read(file)));
    assert.deepEqual(offenders, []);
  });

  it("the intent link starts with prefetching off", () => {
    assert.match(read("components/ui/link.tsx"), /prefetch=\{explicit \? prefetch : intent \? null : false\}/);
  });

  it("details loaders hold a screen of height in the page flow (no CLS when the page lands)", () => {
    for (const file of ["app/movies/[slug]/loading.tsx", "app/series/[id]/loading.tsx", "app/actors/[id]/loading.tsx"]) {
      assert.match(read(file), /<DetailsLoading \/>/, file);
    }
    assert.match(read("components/ui/loader.tsx"), /min-h-\[100svh\]/);
  });

  it("listing posters are visible from the server HTML; similar titles never preload", () => {
    assert.match(read("components/movies/cinema-record-list-page.tsx"), /<CinemaRecordGrid records=\{records\} type=\{type\} aboveFold \/>/);
    assert.doesNotMatch(read("components/movies/details/similar-titles-section.tsx"), /aboveFold/);
    assert.match(read("components/movies/cinema-record-grid.tsx"), /eager=\{aboveFold && index < EAGER_POSTERS\}/);
  });

  it("no Sentry release-health sessions, no PostHog feature-flag calls", () => {
    assert.match(read("instrumentation-client.ts"), /integration\.name !== "BrowserSession"/);
    assert.match(read("lib/analytics.ts"), /advanced_disable_feature_flags: true/);
  });

  it("no Sentry replay, no PostHog heatmaps / dead clicks", () => {
    assert.doesNotMatch(read("instrumentation-client.ts"), /replayIntegration|replaysOnErrorSampleRate/);
    assert.match(read("lib/analytics.ts"), /enable_heatmaps: false/);
    assert.match(read("lib/analytics.ts"), /capture_dead_clicks: false/);
  });

  it("the watching heartbeat is 30 s (pause/resume still go at once)", () => {
    const code = read("lib/use-watching-presence.ts");
    assert.match(code, /const HEARTBEAT_MS = 30_000;/);
    assert.match(code, /if \(position !== undefined && paused\(\) !== lastSentPaused\) push\(\);/);
  });
});

describe("lazy image reveal", () => {
  it("the server HTML never hides an image (it would stay invisible until hydration)", () => {
    const hook = readFileSync(new URL("./use-image-reveal.ts", import.meta.url), "utf8");
    assert.match(hook, /useState<State>\(enabled \? "idle" : "shown"\)/);
    assert.match(hook, /state === "blur" \? "opacity-0"/);
  });

  it("FadeInImage and the poster card use it", () => {
    for (const file of ["../components/ui/fade-in-image.tsx", "../components/movies/cinema-record-card.tsx"]) {
      assert.match(readFileSync(new URL(file, import.meta.url), "utf8"), /useImageReveal\(/);
    }
  });
});

describe("title accent colour", () => {
  const accent = read("components/movies/details/title-accent.tsx");
  const css = read("app/globals.css");

  it("is never set on <html> (a custom property there recomputes the whole page: INP 400+ ms)", () => {
    assert.doesNotMatch(accent, /documentElement|body\.style/);
    assert.doesNotMatch(css, /html\s*\{\s*transition:\s*--title-/);
  });

  it("reaches every .accent-* class in globals.css", () => {
    const listed = new Set([...accent.matchAll(/^\s+"(accent-[\w-]+)",$/gm)].map((match) => match[1]));
    const used = new Set([...css.matchAll(/^\.(accent-[\w-]+)[\s,{:]/gm)].map((match) => match[1]));
    assert.ok(used.size >= 8, `found ${used.size}`);
    assert.deepEqual([...used].filter((name) => !listed.has(name)), []);
  });
});

describe("network logos", () => {
  it("load eagerly: no shimmer box behind the transparent logos (the user disliked it)", () => {
    const src = readFileSync(new URL("../components/movies/discover-filters.tsx", import.meta.url), "utf8");
    assert.doesNotMatch(src, /sizes="120px"\s+loading="lazy"/);
  });
});
