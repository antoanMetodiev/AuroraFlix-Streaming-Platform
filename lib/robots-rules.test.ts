import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BLOCKED_CRAWLERS, NO_CRAWL_PATHS, PRIVATE_PATHS, robotsRules } from "./robots-rules.ts";

describe("robotsRules", () => {
  it("keeps the site open to everyone except the private pages and the actor pages", () => {
    const all = robotsRules().find((r) => r.userAgent === "*");
    assert.ok(all);
    assert.equal(all.allow, "/");
    assert.deepEqual(all.disallow, [...PRIVATE_PATHS, ...NO_CRAWL_PATHS]);
  });

  it("keeps crawlers off the actor pages but not off movies, series or the home page", () => {
    const disallow = robotsRules().find((r) => r.userAgent === "*")?.disallow as string[];
    assert.ok(disallow.includes("/actors/"));
    for (const open of ["/", "/movies", "/series"]) {
      assert.ok(!disallow.some((path) => open === path || open.startsWith(path)), open);
    }
  });

  it("shuts out the SEO-tool crawlers completely", () => {
    const blocked = robotsRules().find((r) => Array.isArray(r.userAgent));
    assert.ok(blocked);
    assert.equal(blocked.disallow, "/");
    for (const bot of ["SemrushBot", "AhrefsBot", "MJ12bot"]) assert.ok((blocked.userAgent as string[]).includes(bot), bot);
  });

  it("never blocks a search engine", () => {
    for (const engine of ["Googlebot", "Bingbot", "YandexBot", "DuckDuckBot", "facebookexternalhit"]) {
      assert.ok(!BLOCKED_CRAWLERS.some((b) => b.toLowerCase() === engine.toLowerCase()), engine);
    }
  });
});
