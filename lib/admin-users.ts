import "server-only";
import { clerkBackend } from "@/lib/clerk-auth";

/**
 * The site owner's users dashboard (/admin/users): lumo-user-svc's
 * internal/admin endpoints (activity, library, friends), the catalogs'
 * /admin/user-comments, and Clerk's own record (sign-in method, last
 * sign-in / activity). All "/admin" paths want the internal secret plus the
 * admin's Clerk id — the routes calling these check the admin first.
 */
const USER_SVC = process.env.USER_SVC_URL ?? "https://lumo-new-user-svc.onrender.com";
const MOVIES_SVC = process.env.MOVIES_SVC_URL ?? "https://lumo-movies-svc.onrender.com";
const SERIES_SVC = process.env.SERIES_SVC_URL ?? "https://lumo-series-svc.onrender.com";

async function call<T>(url: string, adminId: string): Promise<T | null> {
  try {
    const response = await fetch(url, {
      headers: { "X-Internal-Api-Key": process.env.INTERNAL_SERVICE_SECRET ?? "", "X-Clerk-User-Id": adminId },
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) {
      console.error(`admin-users ${url}: ${response.status}`);
      return null;
    }
    return (await response.json()) as T;
  } catch (error) {
    console.error(`admin-users ${url} failed`, error);
    return null;
  }
}

export type ClerkInfo = {
  lastSignInAt: number | null;
  lastActiveAt: number | null;
  createdAt: number;
  providers: string[]; // "google", "email" …
  banned: boolean;
};

function toInfo(user: Awaited<ReturnType<ReturnType<typeof clerkBackend>["users"]["getUser"]>>): ClerkInfo {
  const providers = user.externalAccounts.map((account) => account.provider.replace(/^oauth_/, ""));
  if (user.passwordEnabled) providers.push("email");
  return {
    lastSignInAt: user.lastSignInAt,
    lastActiveAt: user.lastActiveAt,
    createdAt: user.createdAt,
    providers: [...new Set(providers)],
    banned: user.banned,
  };
}

async function clerkInfoAll(): Promise<Record<string, ClerkInfo>> {
  const out: Record<string, ClerkInfo> = {};
  try {
    for (let offset = 0; offset < 5000; offset += 500) {
      const page = await clerkBackend().users.getUserList({ limit: 500, offset });
      for (const user of page.data) out[user.id] = toInfo(user);
      if (page.data.length < 500) break;
    }
  } catch (error) {
    console.error("admin-users clerk list failed", error);
  }
  return out;
}

async function clerkInfoOne(clerkId: string): Promise<ClerkInfo | null> {
  try {
    return toInfo(await clerkBackend().users.getUser(clerkId));
  } catch {
    return null;
  }
}

export async function adminUsersOverview(adminId: string) {
  const [overview, users, clerk] = await Promise.all([
    call<{ totals: Record<string, number>; feed: unknown[]; checked: string }>(`${USER_SVC}/admin/overview?limit=200`, adminId),
    call<{ clerkId: string }[]>(`${USER_SVC}/admin/users`, adminId),
    clerkInfoAll(),
  ]);
  if (!overview || !users) return null;
  return {
    ...overview,
    users: users.map((user) => ({ ...user, clerk: clerk[user.clerkId] ?? null })),
  };
}

type Comments = { comments: unknown[]; reactions: unknown[] };

export async function adminUserDetail(adminId: string, clerkId: string) {
  const id = encodeURIComponent(clerkId);
  const [user, movies, series, clerk] = await Promise.all([
    call<Record<string, unknown>>(`${USER_SVC}/admin/users/${id}`, adminId),
    call<Comments>(`${MOVIES_SVC}/admin/user-comments?clerkId=${id}`, adminId),
    call<Comments>(`${SERIES_SVC}/admin/user-comments?clerkId=${id}`, adminId),
    clerkInfoOne(clerkId),
  ]);
  if (!user) return null;
  return { ...user, clerk, comments: { movies, series } };
}
