import { forbidden, isAdminRequest } from "@/lib/admin";
import { getSessionAuth } from "@/lib/clerk-auth";
import { adminUsersOverview } from "@/lib/admin-users";

export const runtime = "nodejs";

// Admin only: totals, the activity feed and every user (see lib/admin-users.ts).
export async function GET(request: Request) {
  if (!(await isAdminRequest(request))) return forbidden();
  const { userId } = await getSessionAuth(request);
  if (!userId) return forbidden();
  const data = await adminUsersOverview(userId);
  if (!data) return Response.json({ error: "user service unavailable" }, { status: 502 });
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}
