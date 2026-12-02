"use client";

import { useEffect, useState } from "react";
import { StatusPage } from "@/components/layout/status-page";

/**
 * The browser-side half of app/admin/layout.tsx: asks /api/admin/me (Clerk
 * has refreshed the session by then) and shows the admin page only on a
 * yes — anyone else sees the site's 404. Nothing renders while it asks.
 */
export function AdminGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<"checking" | "admin" | "denied">("checking");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/me", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : { admin: false }))
      .then((data: { admin?: boolean }) => !cancelled && setState(data.admin ? "admin" : "denied"))
      .catch(() => !cancelled && setState("denied"));
    return () => {
      cancelled = true;
    };
  }, []);

  if (state === "admin") return <>{children}</>;
  if (state === "denied") return <StatusPage code="404" titleKey="status.notFoundTitle" descriptionKey="status.notFoundDesc" />;
  return <div className="min-h-[60vh]" />;
}
