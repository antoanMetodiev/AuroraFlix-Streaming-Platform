"use client";

import { useEffect, useRef } from "react";

/**
 * While the page scrolls, nothing reacts to the mouse: cards sliding under a
 * resting cursor each went into hover — lifting, animating a big shadow and
 * starting the 450 ms timer that fetches a hover preview — which made
 * scrolling the catalog grids stutter.
 *
 * A transparent full-screen layer is shown while scrolling (until 150 ms
 * after the last scroll event) and catches the pointer instead; the card
 * under the cursor gets its hover back right after. Only this one element
 * changes — toggling pointer-events on <body> instead (the first version)
 * is inherited, so every element on the page got its style recalculated
 * twice per scroll (~60–110 ms frames). The listener never reads layout.
 */
export function ScrollHoverGuard() {
  const shieldRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const shield = shieldRef.current;
    if (!shield) return;
    let timer = 0;
    let active = false;
    const onScroll = () => {
      if (!active) {
        active = true;
        shield.style.display = "block";
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        active = false;
        shield.style.display = "none";
      }, 150);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.clearTimeout(timer);
    };
  }, []);

  return <div ref={shieldRef} aria-hidden className="fixed inset-0 z-[100]" style={{ display: "none" }} />;
}
