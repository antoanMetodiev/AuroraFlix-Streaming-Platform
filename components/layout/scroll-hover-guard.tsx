"use client";

import { useEffect } from "react";

/**
 * While the page scrolls, nothing reacts to the mouse: cards sliding under a
 * resting cursor each went into hover — lifting, animating a big shadow and
 * starting the 450 ms timer that fetches a hover preview — which made
 * scrolling the catalog grids stutter. `html[data-scrolling]` turns pointer
 * events off (globals.css) until 150 ms after the last scroll event; the
 * card under the cursor then gets its hover as usual.
 *
 * The listener only sets an attribute — it never reads layout (scrollY,
 * getBoundingClientRect), so it can't force the style/layout work that a
 * scroll handler reading those would.
 */
export function ScrollHoverGuard() {
  useEffect(() => {
    const root = document.documentElement;
    let timer = 0;
    let active = false;
    const onScroll = () => {
      if (!active) {
        active = true;
        root.setAttribute("data-scrolling", "");
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        active = false;
        root.removeAttribute("data-scrolling");
      }, 150);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.clearTimeout(timer);
      root.removeAttribute("data-scrolling");
    };
  }, []);

  return null;
}
