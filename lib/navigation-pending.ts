/**
 * Is a page navigation on its way (2026-12-06)? A plain click on our Link to
 * another page starts one (components/ui/link.tsx); <NavigationLoader> shows
 * the spinner screen while it's pending and ends them all once the new
 * page's path is there. Only another page counts — a change of the query
 * alone (pagination, genre filters) stays quiet, as before.
 */

type Listener = () => void;

const pending = new Set<symbol>();
const listeners = new Set<Listener>();

/** Never stuck: let go after this (see NAVIGATION_LOADER_MAX_MS). */
const MAX_PENDING_MS = 20_000;
let giveUp: ReturnType<typeof setTimeout> | undefined;

function emit() {
  // Straight on <html>, for the CSS that shows the spinner (app/globals.css).
  if (typeof document !== "undefined") {
    if (pending.size > 0) document.documentElement.setAttribute("data-navigation-pending", "");
    else document.documentElement.removeAttribute("data-navigation-pending");
  }
  clearTimeout(giveUp);
  if (pending.size > 0) giveUp = setTimeout(endPendingNavigations, MAX_PENDING_MS);
  for (const listener of listeners) listener();
}

/** Marks one navigation as pending; call the returned function when it's done. */
export function startPendingNavigation(): () => void {
  const token = Symbol("navigation");
  pending.add(token);
  emit();
  return () => {
    if (pending.delete(token)) emit();
  };
}

/** The new page is there (or we gave up): nothing is pending any more. */
export function endPendingNavigations() {
  if (pending.size === 0) return;
  pending.clear();
  emit();
}

export function isNavigationPending(): boolean {
  return pending.size > 0;
}

export function subscribeNavigationPending(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Does the link lead to another page (pathname), not just another query or
 * hash of this one? Other sites never count.
 */
export function leadsToAnotherPage(href: string, current: { origin: string; pathname: string }): boolean {
  let target: URL;
  try {
    target = new URL(href, `${current.origin}${current.pathname}`);
  } catch {
    return false;
  }
  if (target.origin !== current.origin) return false;
  // A file (the APK, a PDF…) is a download, not a page: nothing to wait for.
  if (/\.[a-z0-9]{2,5}$/i.test(target.pathname)) return false;
  const trim = (path: string) => (path.length > 1 ? path.replace(/\/+$/, "") : path);
  return trim(decodeURIComponentSafe(target.pathname)) !== trim(decodeURIComponentSafe(current.pathname));
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
