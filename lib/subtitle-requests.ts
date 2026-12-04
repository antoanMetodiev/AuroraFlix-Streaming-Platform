import "server-only";

/**
 * Viewers' "Add subtitles" requests — handled by the cloud subtitle workers
 * on the Oracle VM behind the Cloudflare Tunnel (cloud-movies-subtitles-
 * generators / cloud-series-subtitles-generators, see their src/requests.ts;
 * their Render copies are suspended, so there is no fallback), which search OpenSubtitles and
 * Subdl right away and otherwise queue the title for the machine
 * translation. Their /requests endpoints are guarded by the same secret as
 * their /mt endpoints (MT_SECRET there, SUBTITLE_REQUESTS_SECRET here).
 */

const MOVIES_WORKER =
  process.env.CLOUD_MOVIES_SUBTITLES_URL ?? "https://subs-movies-origin.auroraflix.cloud";
const SERIES_WORKER =
  process.env.CLOUD_SERIES_SUBTITLES_URL ?? "https://subs-series-origin.auroraflix.cloud";

export type SubtitleRequestStatus = "searching" | "queued" | "done" | "none" | "limited";

export type SubtitleRequestTarget =
  | { type: "movie"; tmdbId: string }
  | { type: "series"; tmdbId: string; season: number; episode: number };

/** Validates what the browser sent; null if it isn't a movie / episode. */
export function parseTarget(input: Record<string, unknown>): SubtitleRequestTarget | null {
  const tmdbId = String(input.tmdbId ?? "");
  if (!/^\d+$/.test(tmdbId)) return null;
  if (input.type === "movie") return { type: "movie", tmdbId };
  if (input.type !== "series") return null;
  const season = Number(input.season);
  const episode = Number(input.episode);
  if (!Number.isInteger(season) || !Number.isInteger(episode) || season < 0 || episode < 1) return null;
  return { type: "series", tmdbId, season, episode };
}

function workerUrl(target: SubtitleRequestTarget) {
  return `${target.type === "movie" ? MOVIES_WORKER : SERIES_WORKER}/requests`;
}

function headers() {
  return { "Content-Type": "application/json", "x-mt-secret": process.env.SUBTITLE_REQUESTS_SECRET ?? "" };
}

/** The request's status — null when nobody asked yet. Throws when the worker is unreachable. */
export async function getRequestStatus(target: SubtitleRequestTarget): Promise<SubtitleRequestStatus | null> {
  const params = new URLSearchParams({ tmdbId: target.tmdbId });
  if (target.type === "series") {
    params.set("season", String(target.season));
    params.set("episode", String(target.episode));
  }
  const response = await fetch(`${workerUrl(target)}?${params}`, {
    headers: headers(),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`subtitle worker returned ${response.status}`);
  return ((await response.json()) as { status: SubtitleRequestStatus | null }).status;
}

/** Files the request (or returns the one already filed). Throws when the worker is unreachable. */
export async function createRequest(target: SubtitleRequestTarget, userId: string): Promise<SubtitleRequestStatus> {
  const where = target.type === "movie" ? {} : { season: target.season, episode: target.episode };
  const response = await fetch(workerUrl(target), {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ tmdbId: target.tmdbId, ...where, userId }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status === 429) return "limited";
  if (!response.ok) throw new Error(`subtitle worker returned ${response.status}`);
  return ((await response.json()) as { status: SubtitleRequestStatus }).status;
}
