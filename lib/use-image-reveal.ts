"use client";

import { useCallback, useEffect, useState } from "react";
import { blurThumb, SeenImages } from "./image-reveal.ts";

let seenImages: SeenImages | null = null;
function seen() {
  if (!seenImages) {
    let storage: Storage | null = null;
    try {
      storage = window.sessionStorage;
    } catch {
      storage = null;
    }
    seenImages = new SeenImages(1500, storage);
  }
  return seenImages;
}

/** Waits for the <img> to be on screen. */
class ScreenWatch {
  visible = false;
  private observer: IntersectionObserver | null = null;
  private onVisible: (() => void) | null = null;

  start(img: HTMLImageElement) {
    this.stop();
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      this.visible = true;
      observer.disconnect();
      this.onVisible?.();
      this.onVisible = null;
    });
    observer.observe(img);
    this.observer = observer;
  }

  /** Runs `then` now if the image is on screen, else once it gets there. */
  whenVisible(then: () => void) {
    if (this.visible) then();
    else this.onVisible = then;
  }

  stop() {
    this.observer?.disconnect();
    this.observer = null;
  }
}

/**
 * idle       server HTML / before the browser has the <img>: never hidden
 *            (it would stay invisible until hydration), the blurred copy just
 *            sits under it
 * blur       downloading: the blurred copy shows, the sharp image is hidden
 * sharpening loaded and on screen: the sharp image fades in over the blur
 * shown      done; nothing extra in the page
 */
type State = "idle" | "blur" | "sharpening" | "shown";

/**
 * Blur-up for lazy images, like Instagram: a tiny, blurred copy of the
 * picture (TMDB w92) first, then the sharp image fades in over it once it
 * has loaded and is on screen, so the visitor sees it happen. A picture
 * already shown in this tab (revisit, back) appears at once.
 *
 * Off (`enabled` false: the banner, the first posters): nothing changes.
 */
export function useImageReveal(enabled: boolean, src: string | null | undefined) {
  const [state, setState] = useState<State>(enabled ? "idle" : "shown");
  const [watch] = useState(() => new ScreenWatch());

  useEffect(() => () => watch.stop(), [watch]);

  const attach = useCallback(
    (img: HTMLImageElement | null) => {
      if (!img) {
        watch.stop();
        return;
      }
      if (!enabled) return;
      // Already there when the browser hands us the element (loaded before
      // hydration, or a picture shown before in this tab): no effect.
      if ((img.complete && img.naturalWidth > 0) || (src && seen().has(src))) {
        if (src && img.complete) seen().add(src);
        setState("shown");
        return;
      }
      setState((current) => (current === "idle" ? "blur" : current));
      watch.start(img);
    },
    [enabled, src, watch]
  );

  const onLoad = useCallback(() => {
    setState((current) => (current === "idle" ? "shown" : current));
    watch.whenVisible(() => {
      watch.stop();
      setState((current) => (current === "blur" ? "sharpening" : current));
    });
  }, [watch]);

  /** A broken image shouldn't stay hidden behind the blur forever. */
  const onError = useCallback(() => setState("shown"), []);

  const onAnimationEnd = useCallback(() => {
    if (src) seen().add(src);
    setState((current) => (current === "sharpening" ? "shown" : current));
  }, [src]);

  return {
    attach,
    onLoad,
    onError,
    onAnimationEnd,
    /** The tiny blurred copy to show under the image, or null. */
    placeholder: state === "shown" ? null : blurThumb(src),
    /** No TMDB copy (another host): a shimmer stands in. */
    shimmer: state !== "shown" && !blurThumb(src),
    imageClassName: state === "blur" ? "opacity-0" : state === "sharpening" ? "animate-img-in" : "",
  };
}
