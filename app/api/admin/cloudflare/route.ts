import { forbidden, isAdminRequest } from "@/lib/admin";
import { CloudflareConfigError, getCloudflareUsage } from "@/lib/cloudflare-usage";

// Admin only: Cloudflare usage against the Workers Paid allowance, for /admin/cloudflare.
export async function GET(request: Request) {
  if (!(await isAdminRequest(request))) return forbidden();
  const headers = { "Cache-Control": "no-store" };
  try {
    const data = await getCloudflareUsage(new URL(request.url).searchParams.has("fresh"));
    return Response.json(data, { headers });
  } catch (error) {
    if (error instanceof CloudflareConfigError) return Response.json({ error: "not-configured" }, { status: 503, headers });
    console.error("admin cloudflare usage failed", error);
    return Response.json({ error: "cloudflare-unavailable" }, { status: 502, headers });
  }
}
