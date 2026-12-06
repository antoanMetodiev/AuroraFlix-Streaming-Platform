/**
 * Which link navigations are still waiting for their page (2026-12-06): our
 * Link wrapper (components/ui/link.tsx) reports each one through
 * next/link's useLinkStatus, and <NavigationLoader> shows a spinner screen
 * while any is pending. Only navigations to another page count — a change
 * of the query alone (pagination, genre filters) stays quiet, as before.
 */

type Listener = () => void;

const pending = new Set<symbol>();
const listeners = new Set<Listener>();

function emit() {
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
