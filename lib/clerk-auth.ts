import "server-only";
import { createClerkClient } from "@clerk/backend";

// Next.js 16 forces proxy.ts onto the Node.js runtime (no opt-out — see the
// "Runtime" section of node_modules/next/dist/docs/.../proxy.md), and
// @opennextjs/cloudflare currently refuses to build a Node.js
// middleware/proxy for Cloudflare Workers. So this app has no proxy.ts at
// all, and every route that needs the caller's Clerk session authenticates
// itself directly via @clerk/backend — the same primitive clerkMiddleware()
// would otherwise call on our behalf.
const clerkClient = createClerkClient({
  secretKey: process.env.CLERK_SECRET_KEY,
  publishableKey: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
});

// next.auroraflix.cloud: the Oracle VM's test host (deploy/oracle), same app.
const authorizedParties = [
  "http://localhost:3000",
  "https://next.auroraflix.cloud",
  process.env.NEXT_PUBLIC_SITE_URL,
].filter((value): value is string => Boolean(value));

export async function getSessionAuth(request: Request) {
  const requestState = await clerkClient.authenticateRequest(request, {
    authorizedParties,
  });
  // toAuth() returns null for states authenticateRequest can't resolve on
  // its own (e.g. a handshake redirect would normally be needed) — treat
  // those the same as "signed out" since there's no proxy.ts to perform the
  // redirect dance.
  return requestState.toAuth() ?? { userId: null, getToken: async () => null };
}

/**
 * Like getSessionAuth, but tells "signed out" apart from "can't tell yet":
 * a page load whose short-lived session token has expired comes back as a
 * handshake (no proxy.ts to do the redirect), which isn't "signed out".
 */
export async function getSessionState(request: Request): Promise<{ status: "signed-in"; userId: string } | { status: "signed-out" } | { status: "unknown" }> {
  const requestState = await clerkClient.authenticateRequest(request, { authorizedParties });
  if (requestState.status === "signed-in") {
    const userId = requestState.toAuth()?.userId;
    return userId ? { status: "signed-in", userId } : { status: "unknown" };
  }
  return requestState.status === "signed-out" ? { status: "signed-out" } : { status: "unknown" };
}

/** The Clerk backend client — server-only admin reads (lib/admin-users.ts). */
export function clerkBackend() {
  return clerkClient;
}

export async function getClerkUser(request: Request) {
  const auth = await getSessionAuth(request);
  if (!auth.userId) return null;
  return clerkClient.users.getUser(auth.userId);
}
