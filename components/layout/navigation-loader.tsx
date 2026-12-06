"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { Spinner } from "@/components/ui/loader";
import { endPendingNavigations } from "@/lib/navigation-pending";

/** Never stuck: a navigation that didn't happen (an error, a cancel) lets go after this. */
export const NAVIGATION_LOADER_MAX_MS = 20_000;

/**
 * The spinner screen between pages: the same full-screen look as on the way
 * into a movie's details (FullScreenLoader). Always in the page, hidden; a
 * click to another page (components/ui/link.tsx → lib/navigation-pending.ts)
 * sets data-navigation-pending on <html> and CSS shows it (app/globals.css,
 * .navigation-loader) — no React render in between, so it shows while the
 * next page is still on its way. Ends once the new page's path is there.
 */
export function NavigationLoader() {
  const pathname = usePathname();

  // The new page is in: done.
  useEffect(() => {
    endPendingNavigations();
  }, [pathname]);

  return (
    <div aria-hidden className="navigation-loader fixed inset-0 z-100 flex-col items-center justify-center gap-4 bg-background">
      <Spinner size={56} />
    </div>
  );
}
