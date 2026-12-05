"use client";

import NextLink from "next/link";
import { forwardRef, useState, type ComponentProps } from "react";

type Props = ComponentProps<typeof NextLink>;

/**
 * next/link that prefetches on intent (pointer over it, a touch, keyboard
 * focus) instead of as soon as it scrolls into view. Use it for every link
 * on the site (`import Link from "@/components/ui/link"`).
 *
 * Why: with viewport prefetching every page view fetched every visible
 * link's route in the background: the header's /sign-in, /sign-up, /order,
 * /contact, /watchlist and /playlists, the ~60 genre links under every page,
 * the cards in each carousel. That was thousands of Worker requests a day
 * (CPU we pay for) and mobile data spent on pages nobody opened, competing
 * with the page's own images. A hover still gives the route a head start of
 * a few hundred ms before the click.
 *
 * An explicit `prefetch` prop is passed through untouched.
 */
const Link = forwardRef<HTMLAnchorElement, Props>(function Link(
  { prefetch, onMouseEnter, onTouchStart, onFocus, ...props },
  ref
) {
  const [intent, setIntent] = useState(false);
  const explicit = prefetch !== undefined;

  return (
    <NextLink
      ref={ref}
      {...props}
      prefetch={explicit ? prefetch : intent ? null : false}
      onMouseEnter={(event) => {
        if (!intent) setIntent(true);
        onMouseEnter?.(event);
      }}
      onTouchStart={(event) => {
        if (!intent) setIntent(true);
        onTouchStart?.(event);
      }}
      onFocus={(event) => {
        if (!intent) setIntent(true);
        onFocus?.(event);
      }}
    />
  );
});

export default Link;
