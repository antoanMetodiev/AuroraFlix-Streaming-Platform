import { NextResponse, type NextRequest } from "next/server";
import { getSessionAuth } from "@/lib/clerk-auth";
import { createRequest, getRequestStatus, parseTarget } from "@/lib/subtitle-requests";

export const runtime = "nodejs";

/**
 * The "Add subtitles" button under the player (see lib/subtitle-requests).
 *
 *   GET  ?type=movie&tmdbId=…                       → {status}  anyone
 *   GET  ?type=series&tmdbId=…&season=…&episode=…   → {status}  anyone
 *   POST {type, tmdbId, season?, episode?}          → {status}  signed in only
 *
 * status: null (nobody asked yet) | searching | queued | done | none | limited
 */
export async function GET(request: NextRequest) {
  const target = parseTarget(Object.fromEntries(request.nextUrl.searchParams));
  if (!target) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  try {
    return NextResponse.json({ status: await getRequestStatus(target) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("subtitle request status failed", error);
    return NextResponse.json({ error: "Upstream request failed" }, { status: 502 });
  }
}

export async function POST(request: NextRequest) {
  const { userId } = await getSessionAuth(request);
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  const target = parseTarget(body);
  if (!target) return NextResponse.json({ error: "Bad request" }, { status: 400 });

  try {
    const status = await createRequest(target, userId);
    return NextResponse.json({ status }, { status: status === "limited" ? 429 : 200 });
  } catch (error) {
    console.error("subtitle request failed", error);
    return NextResponse.json({ error: "Upstream request failed" }, { status: 502 });
  }
}
