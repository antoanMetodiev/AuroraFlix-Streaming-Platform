import type { Metadata } from "next";
import { AdminUsersDashboard } from "@/components/admin/admin-users-dashboard";

// Admin only (app/admin/layout.tsx 404s everyone else; the API checks too).
export const metadata: Metadata = {
  title: "Потребители",
  robots: { index: false, follow: false },
};

export default function AdminUsersPage() {
  return <AdminUsersDashboard />;
}
