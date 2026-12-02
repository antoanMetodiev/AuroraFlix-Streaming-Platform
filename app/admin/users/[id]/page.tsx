import type { Metadata } from "next";
import { AdminUserDetail } from "@/components/admin/admin-user-detail";

// Admin only (app/admin/layout.tsx 404s everyone else; the API checks too).
export const metadata: Metadata = {
  title: "Потребител",
  robots: { index: false, follow: false },
};

export default async function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdminUserDetail id={decodeURIComponent(id)} />;
}
