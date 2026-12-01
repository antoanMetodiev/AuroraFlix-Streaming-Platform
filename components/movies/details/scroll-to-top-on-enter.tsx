"use client";

import { useLayoutEffect } from "react";

/**
 * A details page always opens at its top (the banner), whichever way it was
 * reached. The site-wide ScrollToTopOnNavigate fires when the URL changes —
 * while loading.tsx's skeleton is still up — so by the time the real page
 * streamed in, the browser's own restoration (back/forward) or a scroll made
 * during the wait could leave it halfway down. This runs when the page itself
 * mounts, once more on the next frame (after the first paint has settled),
 * and again when another title is opened from this one (similar titles).
 *
 * Skipped for a #hash link to a section, which means to land there.
 */
export function ScrollToTopOnEnter({ recordKey }: { recordKey: string }) {
  useLayoutEffect(() => {
    if (window.location.hash) return;
    const toTop = () => window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    toTop();
    const frame = requestAnimationFrame(toTop);
    return () => cancelAnimationFrame(frame);
  }, [recordKey]);

  return null;
}
