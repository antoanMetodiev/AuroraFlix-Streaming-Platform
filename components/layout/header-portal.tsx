"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Why this exists: the header island (HeaderIsland) has `backdrop-blur`, and
 * per the CSS spec a backdrop-filter makes that element the containing block
 * for every `position: fixed` descendant. So a `fixed inset-x-3` drop-down or
 * a `fixed inset-0` click-catcher inside the header is NOT measured against
 * the screen but against the island, which on a phone for a signed-out visitor
 * is only ~160px wide (logo + search + menu). The search panel was squeezed to
 * that width and its Movies/Series buttons spilled out of it (reported on an
 * iPhone, 2026-12-09); the click-catchers only covered the island.
 *
 * Anything `fixed` that lives in the header must go through these helpers.
 * `lib/header-portal.test.ts` keeps it that way.
 */

const BELOW_SM = "(max-width: 639.98px)";

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(BELOW_SM);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/** True on phone widths (below Tailwind's `sm`). False on the server and on first paint. */
export function useBelowSm(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(BELOW_SM).matches,
    () => false,
  );
}

const noopSubscribe = () => () => {};

/** Renders children on document.body (outside the header) once in the browser. */
export function BodyPortal({ children, when = true }: { children: ReactNode; when?: boolean }) {
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (!when || !mounted) return <>{children}</>;
  return createPortal(children, document.body);
}

/** The full-screen "tap outside to close" layer for a header drop-down. */
export function HeaderClickCatcher({ onClose, className = "" }: { onClose: () => void; className?: string }) {
  return (
    <BodyPortal>
      <div aria-hidden className={`fixed inset-0 z-30 ${className}`} onClick={onClose} />
    </BodyPortal>
  );
}
