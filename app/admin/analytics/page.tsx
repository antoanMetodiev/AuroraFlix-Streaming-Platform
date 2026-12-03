import type { Metadata } from "next";
import { AdminAnalyticsDashboard } from "@/components/admin/admin-analytics-dashboard";

// Admin only (app/admin/layout.tsx 404s everyone else; the API checks too).
export const metadata: Metadata = {
  title: "Аналитика",
  robots: { index: false, follow: false },
};

export default function AdminAnalyticsPage() {
  return <AdminAnalyticsDashboard />;
}
