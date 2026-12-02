"use client";

import { useEffect, useState } from "react";
import { useIsAdmin } from "@/lib/use-admin";
import type { AdminBgAudioSources } from "@/app/api/admin/bg-audio-source/route";

function host(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/**
 * Admin only, above the players, under the subtitle note: where this movie's
 * / episode's Bulgarian audio comes from — each source that knows it
 * (ZenoPlay, filmi2k, zamunda.do.am), its page there, how many of its players
 * play, and the player the site hands out. Nothing for anyone else (the
 * server route checks the caller).
 */
export function AdminBgAudioNote({ kind, tmdbId, season, episode }: { kind: "movie" | "tv"; tmdbId: string; season?: string; episode?: string }) {
  const isAdmin = useIsAdmin();
  const [state, setState] = useState<{ key: string; data: AdminBgAudioSources | null } | null>(null);
  const key = `${kind}:${tmdbId}:${season ?? ""}:${episode ?? ""}`;

  useEffect(() => {
    if (!isAdmin || !tmdbId) return;
    let cancelled = false;
    const params = new URLSearchParams({ type: kind === "tv" ? "series" : "movie", tmdbId });
    if (season) params.set("season", season);
    if (episode) params.set("episode", episode);
    fetch(`/api/admin/bg-audio-source?${params}`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: AdminBgAudioSources | null) => !cancelled && setState({ key, data }))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAdmin, kind, tmdbId, season, episode, key]);

  if (!isAdmin) return null;
  const data = state?.key === key ? state.data : undefined;
  const sources = data?.sources ?? [];
  const served = data?.served ?? "";
  const label = `🛠 БГ аудио${kind === "tv" && season && episode ? ` (С${season} Е${episode})` : ""}:`;

  const tone = served ? "border-sky-300/40 bg-sky-600/20 text-sky-100" : "border-white/15 bg-white/[0.06] text-white/70";

  return (
    <div className={`mb-3 flex w-full flex-col gap-1 rounded-xl border px-3 py-2 text-xs sm:text-sm ${tone}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-bold">{label}</span>
        <span className="font-semibold">
          {data === undefined
            ? "проверявам…"
            : sources.length === 0
              ? "нито един източник няма дублаж"
              : served
                ? `пуска се от ${sources.find((s) => s.live.includes(served))?.source ?? "?"} · ${host(served)}`
                : "има източник, но нито един плейър не работи"}
        </span>
      </div>
      {sources.map((s) => (
        <div key={`${s.source}:${s.page}:${s.players[0] ?? ""}`} className="flex min-w-0 flex-wrap items-center gap-x-2 text-[0.6875rem] sm:text-xs">
          <span className="font-semibold">{s.source}</span>
          <span className="opacity-70">
            {s.inCategory ? "в категорията" : "извън категорията"} · {s.live.length}/{s.players.length} плейъра работят
            {s.players.length > 0 ? ` (${[...new Set(s.players.map(host))].join(", ")})` : ""}
          </span>
          <a href={s.page} target="_blank" rel="noreferrer" className="min-w-0 truncate font-mono opacity-60 hover:underline" title={s.page}>
            {s.page}
          </a>
        </div>
      ))}
      {served && (
        <span className="min-w-0 truncate font-mono text-[0.6875rem] opacity-60" title={served}>
          {served}
        </span>
      )}
    </div>
  );
}
