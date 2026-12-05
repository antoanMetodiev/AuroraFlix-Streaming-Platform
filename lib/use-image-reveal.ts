"use client";

import { useCallback, useEffect, useState } from "react";
import { revealOnLoad, type RevealState } from "./image-reveal.ts";

/**
 * The website's version of the app's AuroraImage (lib/widgets/fade_in_image.dart):
 * a below-the-fold image shows a shimmer while it downloads and fades in once
 * it's there — but only when someone is looking at it while it loads. An
 * image already in the cache, or that finished before it scrolled into view,
 * just appears (the old fade-in replayed on every image every time, cached
 * or not, which made the site feel slower than it was).
 *
 * Off (`enabled` false, e.g. the banner and other above-the-fold images):
 * nothing changes, the image is never hidden.
 */
/** When the image came on screen, and the observer that waits for it. */
class ScreenWatch {
  visibleAt: number | null = null;
  private observer: IntersectionObserver | null = null;

  start(img: HTMLImageElement) {
    this.stop();
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting) && this.visibleAt === null) {
        this.visibleAt = performance.now();
        observer.disconnect();
      }
    });
    observer.observe(img);
    this.observer = observer;
  }

  stop() {
    this.observer?.disconnect();
    this.observer = null;
  }
}

export function useImageReveal(enabled: boolean) {
  // "idle" until the <img> reaches the browser: the server HTML never hides
  // an image (it would stay invisible until hydration, loaded or not); the
  // shimmer just sits under it and the image paints over it when it arrives.
  const [state, setState] = useState<RevealState | "idle">(enabled ? "idle" : "shown");
  const [watch] = useState(() => new ScreenWatch());

  useEffect(() => () => watch.stop(), [watch]);

  /** The <img> element callback (named attach, not ref: it is a function, not a ref object). */
  const attach = useCallback(
    (img: HTMLImageElement | null) => {
      watch.stop();
      if (!img || !enabled) return;
      // Loaded before hydration (or straight from the memory cache).
      if (img.complete && img.naturalWidth > 0) {
        setState("shown");
        return;
      }
      setState((current) => (current === "idle" ? "waiting" : current));
      watch.start(img);
    },
    [enabled, watch]
  );

  const onLoad = useCallback(() => {
    watch.stop();
    const loadedAt = performance.now();
    setState((current) => (current === "waiting" ? revealOnLoad(watch.visibleAt, loadedAt) : current === "idle" ? "shown" : current));
  }, [watch]);

  /** A broken image shouldn't stay hidden behind a shimmer forever. */
  const onError = useCallback(() => setState("shown"), []);

  const onAnimationEnd = useCallback(() => setState((current) => (current === "fading" ? "shown" : current)), []);

  return {
    attach,
    onLoad,
    onError,
    onAnimationEnd,
    /** The shimmer sits under the image while it is still loading or fading in. */
    shimmer: state !== "shown",
    imageClassName: state === "waiting" ? "opacity-0" : state === "fading" ? "animate-img-in" : "",
  };
}
