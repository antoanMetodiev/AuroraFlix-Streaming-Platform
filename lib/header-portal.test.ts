/**
 * The header island has backdrop-blur, which makes it the containing block for
 * `position: fixed` descendants (CSS spec). A fixed drop-down inside the header
 * is then sized by the narrow island, not the screen: the search panel for
 * signed-out phones was squeezed and its Movies/Series buttons spilled out
 * (2026-12-09). Every `fixed` element in a header component must be rendered
 * through BodyPortal / HeaderClickCatcher (components/layout/header-portal.tsx)
 * or createPortal.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path: string) => readFileSync(join(root, path), "utf8");

// Components rendered inside <header> (Navigation and what it imports).
const HEADER_FILES = [
  "components/layout/navigation.tsx",
  "components/layout/nav-search.tsx",
  "components/layout/nav-links.tsx",
  "components/layout/language-select.tsx",
  "components/layout/auth-nav.tsx",
  "components/friends/friends-nav-button.tsx",
  "components/friends/notifications-bell.tsx",
];

/** Drops comments and everything inside <BodyPortal>…</BodyPortal>. */
export function outsidePortals(src: string): string {
  return src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1")
    .replace(/<BodyPortal\b[\s\S]*?<\/BodyPortal>/g, "");
}

/** `fixed` used as a class name (not `sm:fixed`-style variants of other things, not words in text). */
export function fixedClasses(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/className=\{?[`"]([^`"]*)[`"]/g)) {
    if (/(^|\s)fixed(\s|$)/.test(m[1])) out.push(m[1].trim().slice(0, 80));
  }
  return out;
}

describe("header drop-downs escape the blurred island", () => {
  it("helper logic: finds fixed outside a portal, ignores it inside", () => {
    const bad = `<div className="fixed inset-0 z-30" />`;
    const good = `<BodyPortal when={x}>\n<div className={\`fixed inset-x-3 \${a}\`}>\n</div>\n</BodyPortal>`;
    assert.equal(fixedClasses(outsidePortals(bad)).length, 1);
    assert.equal(fixedClasses(outsidePortals(good)).length, 0);
    assert.equal(fixedClasses(`<div className="sm:fixed top-0" />`).length, 0);
  });

  for (const file of HEADER_FILES) {
    it(`${file}: no fixed element outside BodyPortal`, () => {
      const src = read(file);
      if (src.includes("createPortal(")) return; // portals itself
      assert.deepEqual(fixedClasses(outsidePortals(src)), [], `${file} renders a fixed element inside the header island`);
    });
  }

  it("search panel is portalled on phones", () => {
    const src = read("components/layout/nav-search.tsx");
    assert.match(src, /<BodyPortal when=\{belowSm\}>[\s\S]*fixed inset-x-3[\s\S]*<\/BodyPortal>/);
    assert.match(src, /<HeaderClickCatcher /);
  });

  it("the island still has backdrop-blur (else this guard can be dropped)", () => {
    assert.match(read("components/layout/header-island.tsx"), /backdrop-blur/);
  });
});
