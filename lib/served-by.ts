/**
 * Who answered the backend calls of one request — Oracle, the Render backup,
 * or the Worker's edge cache — for the admin badge
 * (components/admin/gateway-badge.tsx).
 *
 * worker.ts runs every request inside runWithLedger(); gatewayFetch and the
 * edge-cache hits record into it (recordServed), and the response carries the
 * list in a Server-Timing header ("gw", desc = "via:path,…"). The browser can
 * read Server-Timing for the page load itself (performance API) and for its
 * own fetches, so the badge can show, per page, where its data came from.
 * Nothing here is secret: the same names are in X-Gateway / X-Edge-Cache.
 *
 * No imports from the app: the node test runner loads it as it is.
 */
import { AsyncLocalStorage } from "node:async_hooks";

import { backendPath, type ServedEntry, type ServedVia } from "./served-by-format.ts";

export { backendPath, parseServedBy, servedByHeader, type ServedEntry, type ServedVia } from "./served-by-format.ts";

const MAX_ENTRIES = 20;
// One store for the whole isolate: worker.ts and the Next server bundle each
// get their own copy of this module, so the store must not be module-local.
const KEY = Symbol.for("auroraflix.servedByLedger");
const holder = globalThis as typeof globalThis & { [KEY]?: AsyncLocalStorage<ServedEntry[]> };
const ledger = (holder[KEY] ??= new AsyncLocalStorage<ServedEntry[]>());

/** Runs fn with an empty ledger; returns its result and what was recorded. */
export async function runWithLedger<T>(fn: () => Promise<T>): Promise<{ result: T; entries: ServedEntry[] }> {
  const entries: ServedEntry[] = [];
  const result = await ledger.run(entries, fn);
  return { result, entries };
}

/** Notes who answered a backend call (no-op outside runWithLedger). */
export function recordServed(via: ServedVia, url: string) {
  const entries = ledger.getStore();
  if (entries && entries.length < MAX_ENTRIES) entries.push({ via, path: backendPath(url) });
}

