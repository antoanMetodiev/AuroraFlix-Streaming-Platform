import type { Metadata } from "next";
import { AdminUsersDashboard } from "@/components/admin/admin-users-dashboard";

// Admin only (the API checks the caller) — never indexed.
export const metadata: Metadata = {
  title: "Потребители",
  robots: { index: false, follow: false },
};

export default function AdminUsersPage() {
  return <AdminUsersDashboard />;
}
