/**
 * Spinner screen while a link's next page loads (2026-12-06).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { isNavigationPending, leadsToAnotherPage, startPendingNavigation, subscribeNavigationPending } from "./navigation-pending.ts";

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
});

describe("wiring", () => {
  it("every Link reports its pending page through useLinkStatus", () => {
    const link = read("components/ui/link.tsx");
    assert.match(link, /import NextLink, \{ useLinkStatus \} from "next\/link";/);
    assert.match(link, /<PendingReporter href=/);
    assert.match(link, /leadsToAnotherPage\(href, window\.location\)/);
  });

  it("the loader is in the root layout, waits before showing, stays under the header", () => {
    assert.match(read("app/layout.tsx"), /<NavigationLoader \/>/);
    const loader = read("components/layout/navigation-loader.tsx");
    assert.match(loader, /NAVIGATION_LOADER_DELAY_MS = 200;/);
    assert.match(loader, /z-\[35\]/);
    assert.match(read("components/layout/header-island.tsx"), /fixed inset-x-0 top-0 z-40/);
  });
});
