/**
 * The pure half of lib/served-by.ts (no node:async_hooks), shared with the
 * browser: the Server-Timing "gw" entry that says who answered each backend
 * call of a request — Oracle, the Render backup or the edge cache.
 */
export type ServedVia = "oracle" | "render" | "cache";
export type ServedEntry = { via: ServedVia; path: string };

/** The path of a backend URL, without host and query ("/get-movie-details"). */
export function backendPath(url: string): string {
  try {
    return new URL(url).pathname || "/";
  } catch {
    return url.split("?")[0] || "/";
  }
}

/** Server-Timing header value for a ledger, or null when nothing was called. */
export function servedByHeader(entries: ServedEntry[]): string | null {
  if (entries.length === 0) return null;
  const desc = entries.map((e) => `${e.via}:${encodeURIComponent(e.path)}`).join(",");
  return `gw;desc="${desc}"`;
}

/** Reads the "gw" entry back (from a header value or a PerformanceServerTiming description). */
export function parseServedBy(value: string | null | undefined): ServedEntry[] {
  if (!value) return [];
  const match = /(?:^|,)\s*gw;desc="([^"]*)"/.exec(value);
  const desc = match ? match[1] : value.includes("gw;") ? "" : value;
  return desc
    .split(",")
    .map((part) => {
      const at = part.indexOf(":");
      const via = part.slice(0, at) as ServedVia;
      if (at < 0 || !["oracle", "render", "cache"].includes(via)) return null;
      let path = part.slice(at + 1);
      try {
        path = decodeURIComponent(path);
      } catch {}
      return { via, path };
    })
    .filter((e): e is ServedEntry => e !== null);
}
