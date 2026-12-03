"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { markCatalogFresh } from "@/lib/fresh-catalog";
import { useIsAdmin } from "@/lib/use-admin";

/**
 * Admin only, at the top of a details page: "Remove (DMCA)" — for a
 * copyright takedown request (see /dmca). Deletes the title from the
 * catalog and blocks it for good (app/api/admin/remove-title). Two steps,
 * with an optional note on who asked, since it can't be undone from here.
 * Renders nothing for anyone else.
 */
export function AdminTakedown({ type, tmdbId, title }: { type: "movie" | "series"; tmdbId?: string | null; title: string }) {
  const isAdmin = useIsAdmin();
  const router = useRouter();
  const [step, setStep] = useState<"idle" | "confirm" | "busy" | "done" | "error">("idle");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");

  if (!isAdmin || !tmdbId) return null;

  async function remove() {
    setStep("busy");
    try {
      const response = await fetch("/api/admin/remove-title", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, tmdbId, reason }),
      });
      const data = (await response.json().catch(() => null)) as { removed?: number; error?: string } | null;
      if (!response.ok) throw new Error(data?.error ?? `HTTP ${response.status}`);
      setMessage(`Премахнато (${data?.removed ?? 0} записа) и блокирано. Към началната страница…`);
      setStep("done");
      // The admin's own next pages read past the edge cache (lib/edge-cache.ts).
      markCatalogFresh();
      window.setTimeout(() => router.push("/"), 2500);
    } catch (error) {
      setMessage(`Неуспешно: ${(error as Error).message}`);
      setStep("error");
    }
  }

  return (
    <div className="relative z-10 mx-auto mt-4 w-full max-w-[100rem] px-4 sm:px-6">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-red-400/30 bg-red-950/40 px-3 py-2 text-xs text-red-100 sm:text-sm">
        <ShieldAlert size={16} className="shrink-0" />
        <span className="font-bold">🛠 DMCA</span>

        {step === "idle" && (
          <button
            type="button"
            onClick={() => setStep("confirm")}
            className="cursor-pointer rounded-full border border-red-300/40 px-3 py-1 font-semibold hover:bg-red-500/20"
          >
            Премахни от каталога
          </button>
        )}

        {(step === "confirm" || step === "error") && (
          <>
            <span>
              Премахва „{title}“ ({type === "movie" ? "филм" : "сериал"}, TMDB {tmdbId}) завинаги и го блокира.
            </span>
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Кой поиска / бележка (по желание)"
              maxLength={500}
              className="min-w-48 flex-1 rounded-md border border-red-300/30 bg-black/40 px-2 py-1 text-red-50 placeholder:text-red-200/50"
            />
            <button
              type="button"
              onClick={remove}
              className="cursor-pointer rounded-full bg-red-600 px-3 py-1 font-semibold text-white hover:bg-red-500"
            >
              Да, премахни
            </button>
            <button type="button" onClick={() => setStep("idle")} className="cursor-pointer px-2 py-1 text-red-200/80 hover:text-red-50">
              Отказ
            </button>
          </>
        )}

        {step === "busy" && <span>Премахвам…</span>}
        {(step === "done" || step === "error") && <span className="font-semibold">{message}</span>}
      </div>
    </div>
  );
}
