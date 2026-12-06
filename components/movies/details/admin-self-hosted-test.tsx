"use client";

import { useRef, useState } from "react";
import { useIsAdmin } from "@/lib/use-admin";
import { selfHostedObject } from "@/lib/self-hosted-media";
import type { SelfHostedLink } from "@/app/api/admin/self-hosted/route";

/** What the browser exposes about a file's audio tracks (Chrome: only behind a flag). */
type AudioTrackInfo = { label: string; language: string; enabled: boolean };
type VideoWithTracks = HTMLVideoElement & {
  audioTracks?: { length: number; [index: number]: AudioTrackInfo };
};

/**
 * TEST, admin only (2026-12-06): our own licensed copy of a movie, stored
 * privately in Blomp, played straight from there in a plain <video>. Shown
 * under the player picker only for movies listed in lib/self-hosted-media.ts;
 * nothing for anyone else (the API route checks the caller too). Rendered
 * with key={tmdbId}, so another movie starts from scratch.
 */
export function AdminSelfHostedTest({ tmdbId }: { tmdbId: string }) {
  const isAdmin = useIsAdmin();
  const [link, setLink] = useState<SelfHostedLink | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");
  const [details, setDetails] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);

  if (!isAdmin || !selfHostedObject(tmdbId)) return null;

  const load = async () => {
    setStatus("loading");
    setError("");
    try {
      const response = await fetch(`/api/admin/self-hosted?tmdbId=${encodeURIComponent(tmdbId)}`, { cache: "no-store" });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `HTTP ${response.status}`);
      }
      setLink((await response.json()) as SelfHostedLink);
      setStatus("idle");
    } catch (e) {
      setStatus("error");
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const describe = () => {
    const video = videoRef.current as VideoWithTracks | null;
    if (!video) return;
    const tracks = video.audioTracks;
    const audio =
      tracks && tracks.length > 0
        ? Array.from({ length: tracks.length }, (_, i) => tracks[i])
            .map((t) => `${t.label || t.language || "?"}${t.enabled ? " ✓" : ""}`)
            .join(", ")
        : "браузърът не показва пътечките";
    setDetails(`${video.videoWidth}×${video.videoHeight} · ${Math.round(video.duration / 60)} мин · аудио: ${audio}`);
  };

  return (
    <div className="mb-3 flex w-full flex-col gap-2 rounded-xl border border-amber-300/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-50 sm:text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold">🛠 Тест: собствен файл (Blomp)</span>
        {!link && (
          <button
            type="button"
            onClick={load}
            disabled={status === "loading"}
            className="rounded-lg bg-amber-400 px-3 py-1 font-semibold text-black transition hover:bg-amber-300 disabled:opacity-60"
          >
            {status === "loading" ? "Взимам линк…" : "Пусни"}
          </button>
        )}
        {link && <span className="opacity-80">{link.file} · линкът важи до {new Date(link.expiresAt).toLocaleTimeString("bg-BG")}</span>}
        {status === "error" && <span className="text-red-300">Грешка: {error}</span>}
      </div>
      {link && (
        <>
          <video
            ref={videoRef}
            src={link.url}
            controls
            autoPlay
            preload="metadata"
            playsInline
            onLoadedMetadata={describe}
            onError={() => setDetails("браузърът не може да пусне файла (формат/кодек или достъп)")}
            className="aspect-video w-full rounded-lg bg-black"
          />
          {details && <span className="opacity-80">{details}</span>}
        </>
      )}
    </div>
  );
}
