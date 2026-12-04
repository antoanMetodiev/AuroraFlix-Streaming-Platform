"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useIsAdmin } from "@/lib/use-admin";
import type { GatewayStatus, Probe } from "@/lib/gateway-status";

const REFRESH_MS = 30_000;

/**
 * Admin only, on every page: which backend the site is using right now —
 * Oracle (normal), the Render backup (Oracle is down), or neither. Checked on
 * every page change and every 30 s via /api/admin/gateway-status. Renders
 * nothing for anyone else.
 */
export function GatewayBadge() {
  const isAdmin = useIsAdmin();
  const pathname = usePathname();
  const [status, setStatus] = useState<GatewayStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    const load = () =>
      fetch("/api/admin/gateway-status", { cache: "no-store" })
        .then((response) => (response.ok ? (response.json() as Promise<GatewayStatus>) : Promise.reject(new Error(String(response.status)))))
        .then((data) => {
          if (cancelled) return;
          setStatus(data);
          setFailed(false);
        })
        .catch(() => !cancelled && setFailed(true));
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isAdmin, pathname]);

  if (!isAdmin) return null;

  const serving = failed ? "error" : (status?.serving ?? "loading");
  const look = {
    oracle: { dot: "bg-emerald-400", tone: "border-emerald-300/40 bg-emerald-950/85 text-emerald-100", label: `Oracle${status ? ` · ${status.oracle.ms} ms` : ""}` },
    render: { dot: "bg-orange-400", tone: "border-orange-300/50 bg-orange-950/90 text-orange-100", label: "Render (резерва) — Oracle не отговаря" },
    none: { dot: "bg-red-500", tone: "border-red-300/50 bg-red-950/90 text-red-100", label: "И двата гейтуея не отговарят" },
    error: { dot: "bg-red-500", tone: "border-red-300/50 bg-red-950/90 text-red-100", label: "Статусът не се зареди" },
    loading: { dot: "bg-white/40", tone: "border-white/15 bg-black/80 text-white/70", label: "проверявам…" },
  }[serving];

  return (
    <div className="fixed bottom-24 left-3 z-50 md:bottom-4">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold shadow-lg backdrop-blur ${look.tone}`}
        title="Само за админ: кой бекенд обслужва сайта"
      >
        <span className={`size-2 rounded-full ${look.dot} ${serving === "oracle" ? "" : "animate-pulse"}`} />
        <span>🛠 {look.label}</span>
      </button>
      {open && status && (
        <div className="mt-2 w-64 rounded-xl border border-white/15 bg-black/90 p-3 text-xs text-white/80 shadow-xl backdrop-blur">
          <ProbeRow name="Oracle" probe={status.oracle} />
          {status.render && <ProbeRow name="Render" probe={status.render} />}
          <p className="mt-2 text-white/50">Проверено {new Date(status.checkedAt).toLocaleTimeString("bg-BG")}</p>
        </div>
      )}
    </div>
  );
}

function ProbeRow({ name, probe }: { name: string; probe: Probe }) {
  const detail = probe.ok ? `${probe.ms} ms` : probe.error === "timeout" ? "timeout" : probe.status ? `грешка ${probe.status}` : "недостъпен";
  return (
    <div className="flex items-center justify-between py-0.5">
      <span>{name}</span>
      <span className={probe.ok ? "text-emerald-300" : "text-red-300"}>{probe.ok ? "✓" : "✗"} {detail}</span>
    </div>
  );
}
