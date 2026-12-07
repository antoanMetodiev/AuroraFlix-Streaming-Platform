import { forbidden, isAdminRequest } from "@/lib/admin";
import { OracleUnavailableError, getOracleVm } from "@/lib/oracle-vm";

// Admin only: what the Oracle VM uses (vmstats on the VM), for /admin/oracle.
export async function GET(request: Request) {
  if (!(await isAdminRequest(request))) return forbidden();
  const headers = { "Cache-Control": "no-store" };
  try {
    return Response.json(await getOracleVm(), { headers });
  } catch (error) {
    if (error instanceof OracleUnavailableError) {
      console.warn("admin oracle:", error.message);
      return Response.json({ error: "unavailable" }, { status: 503, headers });
    }
    console.error("admin oracle failed", error);
    return Response.json({ error: "oracle-error" }, { status: 502, headers });
  }
}
