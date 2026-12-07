import type { Metadata } from "next";
import { AdminOracleDashboard } from "@/components/admin/admin-oracle-dashboard";

// Admin only (app/admin/layout.tsx 404s everyone else; the API checks too).
export const metadata: Metadata = {
  title: "Oracle VM",
  robots: { index: false, follow: false },
};

export default function AdminOraclePage() {
  return <AdminOracleDashboard />;
}
