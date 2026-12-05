"use client";

import Image, { type ImageProps } from "next/image";
import { ImagePlaceholder } from "@/components/ui/image-placeholder";
import { useImageReveal } from "@/lib/use-image-reveal";

// A `fill` image (inside a `relative`, sized parent). Loads eagerly by
// default; pass loading="lazy" for images below the fold. Lazy ones blur up
// (lib/use-image-reveal.ts): a tiny blurred copy first, then the sharp
// picture fades in over it. Eager / priority images (the banner, the first
// posters) are never hidden.
export function FadeInImage({ className = "", alt, loading = "eager", priority, onLoad, onError, ...props }: ImageProps) {
  const src = typeof props.src === "string" ? props.src : null;
  const { attach, onLoad: revealLoaded, onError: revealFailed, onAnimationEnd, placeholder, shimmer, imageClassName } = useImageReveal(
    loading === "lazy" && !priority,
    src
  );

  return (
    <>
      <ImagePlaceholder src={placeholder} shimmer={shimmer} contain={className.includes("object-contain")} />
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
