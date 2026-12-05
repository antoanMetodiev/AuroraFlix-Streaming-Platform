/**
 * When a lazy image animates in (lib/use-image-reveal.ts). No imports: the
 * node test runner loads it as it is.
 */

/**
 * A load that ends this soon after the image came on screen counts as
 * instant (it was in the browser's cache, or all but done): no animation.
 */
export const INSTANT_MS = 120;

export type RevealState = "waiting" | "fading" | "shown";

/**
 * What a lazy image does once it has loaded, given when it came on screen
 * (null: it hasn't yet) and when it loaded:
 *  - loaded before anyone could see it (off screen, or from the cache the
 *    moment it scrolled in) → shown at once, no animation;
 *  - the visitor actually watched it load → fades in over the shimmer.
 */
export function revealOnLoad(visibleAt: number | null, loadedAt: number): Exclude<RevealState, "waiting"> {
  if (visibleAt === null) return "shown";
  return loadedAt - visibleAt < INSTANT_MS ? "shown" : "fading";
}
