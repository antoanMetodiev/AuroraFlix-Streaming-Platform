import { forbidden, isAdminRequest } from "@/lib/admin";
import { MOVIES_TAKER_URL, SERIES_TAKER_URL, serviceFetch } from "@/lib/service-urls";

const MOVIES_TAKER = MOVIES_TAKER_URL;
const SERIES_TAKER = SERIES_TAKER_URL;

export type AdminBgAudioSources = {
  served: string;
  sources: { source: string; page: string; inCategory: boolean; players: string[]; live: string[] }[];
};

// Admin only: where this movie's / episode's БГ аудио comes from (the player's
// "🛠 БГ аудио" note). ?type=movie|series&tmdbId=…[&season=…&episode=…]
export async function GET(request: Request) {
  if (!(await isAdminRequest(request))) return forbidden();
  const url = new URL(request.url);
  const series = url.searchParams.get("type") === "series";
  const tmdbId = url.searchParams.get("tmdbId") ?? "";
  const empty: AdminBgAudioSources = { served: "", sources: [] };
  if (!/^\d+$/.test(tmdbId)) return Response.json(empty);

  const query = series
    ? `?season=${encodeURIComponent(url.searchParams.get("season") ?? "")}&episode=${encodeURIComponent(url.searchParams.get("episode") ?? "")}`
    : "";
  try {
    const response = await serviceFetch(`${series ? SERIES_TAKER : MOVIES_TAKER}/admin/bg-audio-sources/${tmdbId}${query}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const data = response.ok ? ((await response.json()) as AdminBgAudioSources) : empty;
    return Response.json({ served: data.served ?? "", sources: data.sources ?? [] }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json(empty, { headers: { "Cache-Control": "no-store" } });
  }
}
