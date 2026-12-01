import { forbidden, isAdminRequest } from "@/lib/admin";
import { getSessionAuth } from "@/lib/clerk-auth";
import { adminUserDetail } from "@/lib/admin-users";

export const runtime = "nodejs";

// Admin only: everything about one user (see lib/admin-users.ts).
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminRequest(request))) return forbidden();
  const { userId } = await getSessionAuth(request);
  if (!userId) return forbidden();
  const { id } = await params;
  const data = await adminUserDetail(userId, id);
  if (!data) return Response.json({ error: "not found or user service unavailable" }, { status: 404 });
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}
