import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { adminPageStatus } from "@/lib/admin";
import { AdminGate } from "@/components/admin/admin-gate";

// Never indexed, never cached — every load is checked.
export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * Every /admin page is for the site's admin only: anyone else gets the plain
 * 404, as if the page didn't exist. Checked on the server from the Clerk
 * session; only when the session token has just expired (the server can't
 * tell who it is) does the browser decide, via /api/admin/me (AdminGate).
 * The /api/admin/* routes check the caller on their own as well.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const requestHeaders = await headers();
  const host = requestHeaders.get("host") ?? "auroraflix.cloud";
  const proto = host.startsWith("localhost") ? "http" : "https";
  const status = await adminPageStatus(new Request(`${proto}://${host}/admin`, { headers: requestHeaders }));
  if (status === "denied") notFound();
  if (status === "admin") return children;
  return <AdminGate>{children}</AdminGate>;
}
