"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useAdminSwitch, useIsAdmin } from "@/lib/use-admin";
import { AdminToolsSwitch } from "@/components/admin/admin-tools-switch";
import type { GatewayStatus, Probe } from "@/lib/gateway-status";
import { parseServedBy, type ServedEntry, type ServedVia } from "@/lib/served-by-format";

const REFRESH_MS = 30_000;
const KEEP_PER_PAGE = 12;

/** One response that carried a "who answered" list (Server-Timing gw). */
type Sighting = { source: "page" | string; entries: ServedEntry[]; at: number };

const VIA: Record<ServedVia, { label: string; dot: string; text: string }> = {
  oracle: { label: "Oracle", dot: "bg-emerald-400", text: "text-emerald-300" },
  render: { label: "Render", dot: "bg-orange-400", text: "text-orange-300" },
  cache: { label: "кеш", dot: "bg-sky-400", text: "text-sky-300" },
};

/**
 * Admin only, on every page: which backend served THIS page — Oracle
 * (normal), the Render backup (Oracle did not answer) or the Worker's edge
 * cache — call by call, plus whether both gateways are up right now.
 *
 * The Worker puts a Server-Timing "gw" list on every response (lib/served-by.ts):
 * read from the performance API for the page load, and from the admin's own
 * fetches (client navigations = RSC requests, /api calls) by wrapping
 * window.fetch while the badge is mounted. Renders nothing for anyone else.
 */
export function GatewayBadge() {
  const isAdmin = useIsAdmin();
  const adminSwitch = useAdminSwitch();
  const pathname = usePathname();
  const [status, setStatus] = useState<GatewayStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<Record<string, Sighting[]>>({});

  // Health of both gateways: on every page change and every 30 s.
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

  // Who answered: the page load, then every same-origin response.
  useEffect(() => {
    if (!isAdmin) return;
    const note = (page: string, source: string, entries: ServedEntry[]) => {
      if (entries.length === 0) return;
      setSeen((all) => ({ ...all, [page]: [{ source, entries, at: Date.now() }, ...(all[page] ?? [])].slice(0, KEEP_PER_PAGE) }));
    };

    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const timing = nav?.serverTiming?.find((t) => t.name === "gw");
    if (nav && timing) note(new URL(nav.name).pathname, "page", parseServedBy(timing.description));

    const original = window.fetch;
    const wrapped: typeof fetch = async (input, init) => {
      const response = await original(input, init);
      try {
        const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const url = new URL(raw, window.location.href);
        const entries = url.origin === window.location.origin ? parseServedBy(response.headers.get("server-timing")) : [];
        if (entries.length > 0) {
          const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
          const isPage = url.searchParams.has("_rsc") || headers.has("rsc");
          note(isPage ? url.pathname : window.location.pathname, isPage ? "page" : url.pathname, entries);
        }
      } catch {}
      return response;
    };
    window.fetch = wrapped;
    return () => {
      if (window.fetch === wrapped) window.fetch = original;
    };
  }, [isAdmin]);

  // Tools switched off: only a faint 🛠 to switch them back on.
  if (adminSwitch.show && !adminSwitch.enabled) {
    return (
      <button
        type="button"
        onClick={() => adminSwitch.setEnabled(true)}
        className="fixed bottom-24 left-3 z-50 flex size-7 items-center justify-center rounded-full border border-white/10 bg-black/50 text-xs opacity-40 transition hover:opacity-100 md:bottom-4"
        title="Админ инструментите са изключени — включи ги"
        aria-label="Включи админ инструментите"
      >
        🛠
      </button>
    );
  }
  if (!isAdmin) return null;

  const here = seen[pathname] ?? [];
  const pageLoad = here.find((s) => s.source === "page");
  const calls = here.filter((s) => s.source !== "page");
  const all = here.flatMap((s) => s.entries);
  const count = (via: ServedVia) => all.filter((e) => e.via === via).length;
  const usedRender = count("render") > 0;

  const serving = failed ? "error" : usedRender ? "render" : (status?.serving ?? "loading");
  const look = {
    oracle: { dot: "bg-emerald-400", tone: "border-emerald-300/40 bg-emerald-950/85 text-emerald-100", label: `Oracle${status ? ` · ${status.oracle.ms} ms` : ""}` },
    render: {
      dot: "bg-orange-400",
      tone: "border-orange-300/50 bg-orange-950/90 text-orange-100",
      label: usedRender ? `Render обслужи ${count("render")} заявки тук` : "Render (резерва) — Oracle не отговаря",
    },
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
        title="Само за админ: кой бекенд обслужва тази страница"
      >
        <span className={`size-2 rounded-full ${look.dot} ${serving === "oracle" ? "" : "animate-pulse"}`} />
        <span>🛠 {look.label}</span>
      </button>
      {open && (
        <div className="mt-2 max-h-[70vh] w-80 overflow-y-auto rounded-xl border border-white/15 bg-black/90 p-3 text-xs text-white/80 shadow-xl backdrop-blur">
          <AdminToolsSwitch className="mb-3 text-white/80" />
          <p className="text-white/50">Страница</p>
          <p className="mb-2 break-all font-mono text-[11px] text-white">{pathname}</p>

          {all.length > 0 ? (
            <p className="mb-2">
              {(["oracle", "cache", "render"] as const).map((via) => (
                <span key={via} className={`mr-3 ${VIA[via].text}`}>
                  {VIA[via].label} {count(via)}
                </span>
              ))}
            </p>
          ) : (
            <p className="mb-2 text-white/50">Още няма заявки към бекенда от тази страница (или са от кеша на браузъра).</p>
          )}

          {pageLoad && <Calls title="Зареждане на страницата (сървър)" entries={pageLoad.entries} />}
          {calls.map((s) => (
            <Calls key={`${s.source}-${s.at}`} title={`От браузъра: ${s.source}`} entries={s.entries} />
          ))}

          <div className="mt-2 border-t border-white/10 pt-2">
            <p className="mb-1 text-white/50">Гейтуеите в момента</p>
            {status ? (
              <>
                <ProbeRow name="Oracle" probe={status.oracle} />
                {status.render && <ProbeRow name="Render" probe={status.render} />}
                <p className="mt-1 text-white/50">Проверено {new Date(status.checkedAt).toLocaleTimeString("bg-BG")}</p>
              </>
            ) : (
              <p className="text-white/50">{failed ? "Статусът не се зареди" : "проверявам…"}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Calls({ title, entries }: { title: string; entries: ServedEntry[] }) {
  return (
    <div className="mb-2">
      <p className="mb-0.5 break-all text-white/50">{title}</p>
      {entries.map((e, i) => (
        <div key={i} className="flex items-center gap-2 py-0.5">
          <span className={`size-1.5 shrink-0 rounded-full ${VIA[e.via].dot}`} />
          <span className={`w-12 shrink-0 ${VIA[e.via].text}`}>{VIA[e.via].label}</span>
          <span className="truncate font-mono text-[11px] text-white/70" title={e.path}>
            {e.path}
          </span>
        </div>
      ))}
    </div>
  );
}

function ProbeRow({ name, probe }: { name: string; probe: Probe }) {
  const detail = probe.ok ? `${probe.ms} ms` : probe.error === "timeout" ? "timeout" : probe.status ? `грешка ${probe.status}` : "недостъпен";
  return (
    <div className="flex items-center justify-between py-0.5">
      <span>{name}</span>
      <span className={probe.ok ? "text-emerald-300" : "text-red-300"}>
        {probe.ok ? "✓" : "✗"} {detail}
      </span>
    </div>
  );
}
