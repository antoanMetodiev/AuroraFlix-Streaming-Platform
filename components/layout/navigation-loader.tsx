"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { FullScreenLoader } from "@/components/ui/loader";
import { endPendingNavigations, isNavigationPending, subscribeNavigationPending } from "@/lib/navigation-pending";

/** A navigation that's done by then shows no spinner at all (no flash). */
export const NAVIGATION_LOADER_DELAY_MS = 120;
/** Never stuck: a navigation that didn't happen (an error, a cancel) lets go after this. */
export const NAVIGATION_LOADER_MAX_MS = 20_000;

/**
 * The spinner screen between pages: the same full-screen loader as on the
 * way into a movie's details (DetailsLoading). Starts on a click to another
 * page (components/ui/link.tsx) and ends as soon as the new page's path is
 * there. Rendered once, in the root layout.
 */
export function NavigationLoader() {
  const pathname = usePathname();
  const pending = useSyncExternalStore(subscribeNavigationPending, isNavigationPending, () => false);
  const [visible, setVisible] = useState(false);

  // The new page is in: done.
  useEffect(() => {
    endPendingNavigations();
  }, [pathname]);

  useEffect(() => {
    if (!pending) {
      const hide = setTimeout(() => setVisible(false), 0);
      return () => clearTimeout(hide);
    }
    const show = setTimeout(() => setVisible(true), NAVIGATION_LOADER_DELAY_MS);
    const giveUp = setTimeout(endPendingNavigations, NAVIGATION_LOADER_MAX_MS);
    return () => {
      clearTimeout(show);
      clearTimeout(giveUp);
    };
  }, [pending]);

  return visible ? <FullScreenLoader /> : null;
}
