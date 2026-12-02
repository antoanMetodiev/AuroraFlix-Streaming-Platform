import type { Metadata } from "next";
import { AdminActorTranslations } from "@/components/admin/admin-actor-translations";

// Admin only (app/admin/layout.tsx 404s everyone else; the API checks too).
export const metadata: Metadata = {
  title: "Преводи",
  robots: { index: false, follow: false },
};

export default function AdminActorsPage() {
  return <AdminActorTranslations />;
}
