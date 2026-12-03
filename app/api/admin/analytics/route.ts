import { forbidden, isAdminRequest } from "@/lib/admin";
import { ANALYTICS_RANGES, AnalyticsConfigError, getAnalytics, type AnalyticsRange } from "@/lib/posthog-admin";

export const runtime = "nodejs";

// Admin only: the site's PostHog analytics, boiled down for /admin/analytics.
export async function GET(request: Request) {
  if (!(await isAdminRequest(request))) return forbidden();
  const url = new URL(request.url);
  const asked = Number(url.searchParams.get("days"));
  const days = ((ANALYTICS_RANGES as readonly number[]).includes(asked) ? asked : 7) as AnalyticsRange;
  try {
    const data = await getAnalytics(days, url.searchParams.has("fresh"));
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AnalyticsConfigError) {
      return Response.json({ error: "not-configured", detail: error.message }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    console.error("admin analytics failed", error);
    return Response.json({ error: "posthog-unavailable" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
