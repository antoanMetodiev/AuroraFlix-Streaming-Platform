import { NextResponse, type NextRequest } from "next/server";
import { getSessionAuth, clerkBackend } from "@/lib/clerk-auth";
import { edgeCache } from "@/lib/edge-cache";
import { buildContactEmail, parseContact, sendContactEmail, takeContactSlot } from "@/lib/contact";

/**
 * POST {name, email, category, message, website, startedAt, client?} — the
 * contact form (/contact, and the app's Contact screen). Sends the message
 * by Resend to CONTACT_TO_EMAIL; the address never leaves the server.
 *
 *   200 {ok:true}                     sent (also the silent answer to bots)
 *   400 {error: ContactError}         invalid form
 *   429 {error:"limited", retryAfterS} more than 5 messages in an hour
 *   503 {error:"unavailable"}          Resend failed or isn't configured
 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = parseContact(body);
  if (!parsed.ok) return json({ error: parsed.error }, 400);
  // Honeypot filled or sent in a blink: look successful, send nothing.
  if (parsed.bot) return json({ ok: true }, 200);

  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const slot = await takeContactSlot(edgeCache(), ip);
  if (!slot.allowed) return json({ error: "limited", retryAfterS: slot.retryAfterS }, 429);

  // Who wrote it, when signed in — only for the owner's eyes, in the e-mail.
  let userId: string | null = null;
  let userLabel: string | null = null;
  try {
    userId = (await getSessionAuth(request)).userId ?? null;
    if (userId) {
      const user = await clerkBackend().users.getUser(userId);
      userLabel = user.username || user.primaryEmailAddress?.emailAddress || null;
    }
  } catch {
    // Signed out or Clerk unreachable: the message still goes.
  }

  const b = body as Record<string, unknown>;
  const email = buildContactEmail(parsed.value, {
    userId,
    userLabel,
    userAgent: b.client === "app" ? `AuroraFlix-App ${request.headers.get("user-agent") ?? ""}` : request.headers.get("user-agent"),
    locale: b.locale === "en" ? "en" : "bg",
    sentAt: new Date(),
  });
  const sent = await sendContactEmail(email, {
    apiKey: process.env.RESEND_API_KEY,
    from: process.env.CONTACT_FROM_EMAIL || "AuroraFlix <contact@auroraflix.cloud>",
    to: process.env.CONTACT_TO_EMAIL,
  });
  if (!sent.ok) {
    console.error("contact form:", sent.reason);
    return json({ error: "unavailable" }, 503);
  }
  return json({ ok: true }, 200);
}

function json(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
