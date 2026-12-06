/**
 * Spinner screen between pages (2026-12-06).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { endPendingNavigations, isNavigationPending, leadsToAnotherPage, startPendingNavigation, subscribeNavigationPending } from "./navigation-pending.ts";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const here = { origin: "https://auroraflix.cloud", pathname: "/movies" };

describe("which navigations get the spinner", () => {
  it("another page does", () => {
    assert.equal(leadsToAnotherPage("/series", here), true);
    assert.equal(leadsToAnotherPage("/", here), true);
    assert.equal(leadsToAnotherPage("/movies/The%20Hunt-514847", here), true);
    assert.equal(leadsToAnotherPage("https://auroraflix.cloud/watchlist", here), true);
  });

  it("the same page with another query or hash does not (pagination, filters)", () => {
    assert.equal(leadsToAnotherPage("/movies?page=2", here), false);
    assert.equal(leadsToAnotherPage("/movies/?genre=drama", here), false);
    assert.equal(leadsToAnotherPage("?page=3", here), false);
    assert.equal(leadsToAnotherPage("#watch", here), false);
  });

  it("a file download does not; a title with a dot in it still does", () => {
    assert.equal(leadsToAnotherPage("/downloads/auroraflix.apk", here), false);
    assert.equal(leadsToAnotherPage("/bg-player.html#file=x", here), false);
    assert.equal(leadsToAnotherPage("/movies/St.%20Elmo's%20Fire-11557", here), true);
  });

  it("other sites never do", () => {
    assert.equal(leadsToAnotherPage("https://example.com/movies", here), false);
  });

  it("an encoded path is the same page", () => {
    assert.equal(leadsToAnotherPage("/movies/The Hunt-514847", { ...here, pathname: "/movies/The%20Hunt-514847" }), false);
  });
});

describe("pending store", () => {
  it("is pending until every started navigation is done, and tells listeners", () => {
    let calls = 0;
    const unsubscribe = subscribeNavigationPending(() => calls++);
    assert.equal(isNavigationPending(), false);
    const doneA = startPendingNavigation();
    const doneB = startPendingNavigation();
    assert.equal(isNavigationPending(), true);
    doneA();
    assert.equal(isNavigationPending(), true);
    doneB();
    doneB();
    assert.equal(isNavigationPending(), false);
    assert.equal(calls, 4, "a second done() changes nothing");
    unsubscribe();
  });

  it("the new page ends every pending navigation at once", () => {
    startPendingNavigation();
    startPendingNavigation();
    endPendingNavigations();
    assert.equal(isNavigationPending(), false);
  });
});

describe("wiring", () => {
  it("a plain click on our Link to another page starts it (not useLinkStatus: it never fired)", () => {
    const link = read("components/ui/link.tsx");
    assert.ok(!link.includes("useLinkStatus("));
    assert.ok(
      link.includes(
        "if (isPlainNavigation(event, props.target) && !props.download && leadsToAnotherPage(href, window.location)) startPendingNavigation();",
      ),
    );
    assert.ok(link.includes("event.button === 0"));
    assert.ok(link.includes("!event.metaKey"));
  });

  it("the loader: root layout, full screen like the details loader, shown by CSS at once, ends with the new path", () => {
    assert.ok(read("app/layout.tsx").includes("<NavigationLoader />"));
    const loader = read("components/layout/navigation-loader.tsx");
    assert.ok(loader.includes("navigation-loader fixed inset-0 z-100"));
    assert.match(loader, /useEffect\(\(\) => \{\n\s*endPendingNavigations\(\);\n\s*\}, \[pathname\]\);/);
    const css = read("app/globals.css");
    assert.ok(css.includes("html[data-navigation-pending] .navigation-loader {"));
    assert.ok(read("lib/navigation-pending.ts").includes("document.documentElement.setAttribute(\"data-navigation-pending\", \"\")"));
  });

});
