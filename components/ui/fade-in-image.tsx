"use client";

import Image, { type ImageProps } from "next/image";
import { useImageReveal } from "@/lib/use-image-reveal";

// A `fill` image (inside a `relative`, sized parent). Loads eagerly by
// default; pass loading="lazy" for images below the fold. Lazy ones show a
// shimmer while they download and fade in, but only when someone is watching
// them load: a cached image just appears (lib/use-image-reveal.ts). Eager /
// priority images (the banner, the first posters) are never hidden.
export function FadeInImage({ className = "", alt, loading = "eager", priority, onLoad, onError, ...props }: ImageProps) {
  const { attach, onLoad: revealLoaded, onError: revealFailed, onAnimationEnd, shimmer, imageClassName } = useImageReveal(loading === "lazy" && !priority);

  return (
    <>
      {shimmer && <span aria-hidden className="img-shimmer pointer-events-none absolute inset-0" />}
      <Image
        ref={attach}
        loading={loading}
        priority={priority}
        {...props}
        alt={alt}
        fill
        onLoad={(event) => {
          revealLoaded();
          onLoad?.(event);
        }}
        onError={(event) => {
          revealFailed();
          onError?.(event);
        }}
        onAnimationEnd={onAnimationEnd}
        className={`${className} ${imageClassName}`}
      />
    </>
  );
}
