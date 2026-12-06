import { ownMediaLink } from "@/lib/self-hosted-media";

export const runtime = "nodejs";

/**
 * Our own licensed copy of a movie (lib/self-hosted-media.ts): a link that
 * expires, for player 1 (БГ аудио) on the site and in the app.
 * 200 {url, expiresAt} | 404 when we have no file of it (or no storage keys).
 * Never cached: every answer carries a fresh signature.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ tmdbId: string }> }) {
  const { tmdbId } = await params;
  const headers = { "Cache-Control": "no-store" };
  try {
    const link = await ownMediaLink(tmdbId);
    return link ? Response.json(link, { headers }) : Response.json({ error: "not found" }, { status: 404, headers });
  } catch {
    return Response.json({ error: "not found" }, { status: 404, headers });
  }
}
