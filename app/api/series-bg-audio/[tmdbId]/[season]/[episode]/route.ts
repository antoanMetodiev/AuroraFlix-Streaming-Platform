const SERIES_SUBTITLES_TAKER_URL =
  process.env.SERIES_SUBTITLES_TAKER_URL ??
  "https://lumo-series-subtitles-taker-svc.onrender.com";

export const runtime = "nodejs";

/**
 * The episode's Bulgarian-dubbed player (zamunda.do.am, a videa.hu embed),
 * in the same shape as /api/bg-audio-source answers for a movie — so the
 * player section offers it as its second БГ аудио player (filmi2kEmbedUrl,
 * embedded as it is, no Referer). 404 when the episode has no dub.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ tmdbId: string; season: string; episode: string }> }
) {
  const { tmdbId, season, episode } = await params;
  const seasonNumber = Number(season);
  const episodeNumber = Number(episode);

  if (!/^\d+$/.test(tmdbId) || !Number.isInteger(seasonNumber) || !Number.isInteger(episodeNumber)) {
    return new Response("Bad episode", { status: 400 });
  }

  try {
    const response = await fetch(`${SERIES_SUBTITLES_TAKER_URL}/get-bg-audio-episodes/${tmdbId}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });

    if (response.ok) {
      const data = (await response.json()) as {
        tmdbId?: string;
        episodes?: { season: number; episode: number; embedUrl: string }[];
      };
      const match = data.episodes?.find((item) => item.season === seasonNumber && item.episode === episodeNumber);
      if (data.tmdbId === tmdbId && match?.embedUrl) {
        return Response.json(
          { tmdbId, embedUrl: "", audioLanguages: [], filmi2kEmbedUrl: match.embedUrl },
          { headers: { "Cache-Control": "public, max-age=3600" } }
        );
      }
    } else {
      console.error(`series-bg-audio service returned ${response.status} for tmdbId=${tmdbId}`);
    }
  } catch (error) {
    console.error(`series-bg-audio request failed for tmdbId=${tmdbId}`, error);
  }

  return Response.json({ error: "no Bulgarian audio" }, { status: 404, headers: { "Cache-Control": "public, max-age=600" } });
}
