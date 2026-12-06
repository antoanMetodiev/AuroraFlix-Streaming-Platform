"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Spinner } from "@/components/ui/loader";
import { isNavigationPending, subscribeNavigationPending } from "@/lib/navigation-pending";

/** A quick navigation finishes before this, without a flash of the spinner. */
export const NAVIGATION_LOADER_DELAY_MS = 200;

/**
 * The spinner screen while a link's next page is on its way (see
 * lib/navigation-pending.ts). Covers the page but stays under the header and
 * the phone's bottom bar (both z-40), so the navigation itself stays visible.
 * Rendered once, in the root layout, outside the pages' isolated layer.
 */
export function NavigationLoader() {
  const pending = useSyncExternalStore(subscribeNavigationPending, isNavigationPending, () => false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!pending) {
      // Hidden right away once the page is there.
      const hide = setTimeout(() => setVisible(false), 0);
      return () => clearTimeout(hide);
    }
    const show = setTimeout(() => setVisible(true), NAVIGATION_LOADER_DELAY_MS);
    return () => clearTimeout(show);
  }, [pending]);

  if (!visible) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="animate-modal-backdrop-in fixed inset-0 z-[35] flex items-center justify-center bg-background/95"
    >
      <Spinner size={48} className="text-foreground/80" />
    </div>
  );
}
