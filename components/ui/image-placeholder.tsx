/**
 * What sits under a lazy image while it loads (lib/use-image-reveal.ts): the
 * picture's tiny TMDB copy, blurred, in its own colours (Instagram-style), or
 * a shimmer for pictures from other hosts.
 */
export function ImagePlaceholder({ src, shimmer, contain = false }: { src: string | null; shimmer: boolean; contain?: boolean }) {
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- a ~5 KB blurred preview, no optimisation needed
      <img
        src={src}
        alt=""
        aria-hidden
        loading="lazy"
        decoding="async"
        className={`pointer-events-none absolute inset-0 h-full w-full scale-110 blur-xl ${contain ? "object-contain" : "object-cover"}`}
      />
    );
  }
  if (shimmer) return <span aria-hidden className="img-shimmer pointer-events-none absolute inset-0" />;
  return null;
}
