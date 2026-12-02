import "server-only";
import { clerkBackend, getClerkUser, getSessionState } from "@/lib/clerk-auth";

/**
 * The site owner's tools (subtitle sources on players / cards, the
 * subtitle-source filter) are for the admin account only. Checked on the
 * server, from the Clerk session — the browser only ever learns yes / no.
 *
 * The repository is public, so the admin's address isn't written here:
 * only its SHA-256 (lowercased, trimmed). ADMIN_EMAILS (comma-separated,
 * plain) can add more without a code change.
 */
const ADMIN_EMAIL_SHA256 = new Set(["6384a778b6155e4a94996cda64e12ec9bf813abb1623bb93c45470fd2589b20a"]);

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

type ClerkUser = NonNullable<Awaited<ReturnType<typeof getClerkUser>>>;

async function isAdminUser(user: ClerkUser): Promise<boolean> {
  const extra = new Set(
    (process.env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  );
  for (const address of user.emailAddresses) {
    if (address.verification?.status !== "verified") continue;
    const email = address.emailAddress.trim().toLowerCase();
    if (extra.has(email) || ADMIN_EMAIL_SHA256.has(await sha256(email))) return true;
  }
  return false;
}

export async function isAdminRequest(request: Request): Promise<boolean> {
  let user;
  try {
    user = await getClerkUser(request);
  } catch {
    return false;
  }
  return user ? isAdminUser(user) : false;
}

/**
 * For the /admin pages (app/admin/layout.tsx): "admin", "denied" (signed out
 * or someone else), or "unknown" — the session token expired and only the
 * browser can refresh it, so the client gate asks /api/admin/me instead.
 */
export async function adminPageStatus(request: Request): Promise<"admin" | "denied" | "unknown"> {
  try {
    const session = await getSessionState(request);
    if (session.status === "signed-out") return "denied";
    if (session.status === "unknown") return "unknown";
    const user = await clerkBackend().users.getUser(session.userId);
    return (await isAdminUser(user)) ? "admin" : "denied";
  } catch {
    return "unknown";
  }
}

export function forbidden() {
  return Response.json({ error: "forbidden" }, { status: 403, headers: { "Cache-Control": "no-store" } });
}
