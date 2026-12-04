import type { Metadata } from "next";
import { AdminCloudflareDashboard } from "@/components/admin/admin-cloudflare-dashboard";

// Admin only (app/admin/layout.tsx 404s everyone else; the API checks too).
export const metadata: Metadata = {
  title: "Cloudflare",
  robots: { index: false, follow: false },
};

export default function AdminCloudflarePage() {
  return <AdminCloudflareDashboard />;
}
