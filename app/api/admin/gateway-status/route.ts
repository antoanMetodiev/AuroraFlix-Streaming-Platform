import { forbidden, isAdminRequest } from "@/lib/admin";
import { gatewayStatus } from "@/lib/gateway-status";

// Admin only: is the site on Oracle right now, or on the Render backup?
export async function GET(request: Request) {
  if (!(await isAdminRequest(request))) return forbidden();
  return Response.json(await gatewayStatus(), { headers: { "Cache-Control": "no-store" } });
}
