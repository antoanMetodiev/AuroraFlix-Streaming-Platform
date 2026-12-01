import type { Metadata } from "next";
import { AdminActorTranslations } from "@/components/admin/admin-actor-translations";

// Admin only (the API checks the caller) — never indexed.
export const metadata: Metadata = {
  title: "Актьори · преводи",
  robots: { index: false, follow: false },
};

export default function AdminActorsPage() {
  return <AdminActorTranslations />;
}
