"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "@/components/ui/link";
import { Captions, Check, Clock, Info } from "lucide-react";
import { Spinner } from "@/components/ui/loader";
import { useAuth } from "@/lib/auth";
import { useTranslation } from "@/lib/i18n/locale-context";
import { track } from "@/lib/analytics";

type Status = "searching" | "queued" | "done" | "none" | "limited" | "throttled" | "error";

/** How often to look again while a request is open. */
const POLL_MS: Partial<Record<Status, number>> = { searching: 5_000, queued: 60_000 };

/**
 * Above the players, only when this movie / episode has no Bulgarian
 * subtitle of ours: "Add subtitles". Signed-in viewers file a request (see
 * app/api/subtitles/request) — OpenSubtitles + Subdl are searched right
 * away, otherwise the title is machine-translated, usually within 15 minutes
 * (the VM's local translation takes requests first).
 * Watches the request while the page is open and calls `onReady` once the
 * subtitle exists, so the player picks it up without a reload.
 */
export function SubtitleRequest({
  kind,
  tmdbId,
  season,
  episode,
  onReady,
}: {
  kind: "movie" | "tv";
  tmdbId: string;
  season?: string;
  episode?: string;
  onReady: () => void;
}) {
  const { t } = useTranslation();
  const { isSignedIn } = useAuth();
  const pathname = usePathname();
  const key = `${kind}:${tmdbId}:${season ?? ""}:${episode ?? ""}`;
  // Remembered with the title it is for, so another episode starts afresh.
  const [state, setState] = useState<{ key: string; status: Status | null; busy?: boolean } | null>(null);
  const current = state?.key === key ? state : null;
  const status = current?.status ?? null;

  const params = new URLSearchParams({ type: kind === "tv" ? "series" : "movie", tmdbId });
  if (kind === "tv" && season && episode) {
    params.set("season", season);
    params.set("episode", episode);
  }
  const query = params.toString();

  // An earlier request for this title (by anyone), then — while it is
  // open — a look every few seconds / every minute.
  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    const check = () =>
      fetch(`/api/subtitles/request?${query}`, { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .then((data: { status: Status | null } | null) => {
          if (cancelled || !data) return;
          setState((prev) => (prev?.key === key && prev.busy ? prev : { key, status: data.status }));
          if (data.status === "done") onReady();
          const wait = data.status ? POLL_MS[data.status] : undefined;
          if (wait) timer = window.setTimeout(check, wait);
        })
        .catch(() => {});
    void check();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // Re-armed when a new request opens (status flips to searching).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, query, status === "searching" || status === "queued"]);

  async function request() {
    setState({ key, status, busy: true });
    try {
      const response = await fetch("/api/subtitles/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(params)),
      });
      const data = (await response.json().catch(() => null)) as { status?: Status; error?: string } | null;
      // "rate_limited" = too many tries in a minute (worker.ts); any other 429 = today's limit.
      const next: Status =
        response.status === 429 ? (data?.error === "rate_limited" ? "throttled" : "limited") : data?.status ?? "error";
      setState({ key, status: response.ok || response.status === 429 ? next : "error" });
      track("subtitles_requested", { status: next });
      if (next === "done") onReady();
    } catch {
      setState({ key, status: "error" });
    }
  }

  const busy = current?.busy ?? false;

  let icon = <Captions size={20} />;
  let title = t("subRequest.title");
  let text = t("subRequest.hint");
  if (status === "searching" || busy) {
    icon = <Spinner size={20} />;
    title = t("subRequest.searching");
    text = t("subRequest.searchingHint");
  } else if (status === "queued") {
    icon = <Clock size={20} />;
    title = t("subRequest.queued");
    text = t("subRequest.queuedHint");
  } else if (status === "done") {
    icon = <Check size={20} />;
    title = t("subRequest.done");
    text = "";
  } else if (status === "none") {
    icon = <Info size={20} />;
    title = t("subRequest.none");
    text = t("subRequest.noneHint");
  } else if (status === "limited") {
    icon = <Info size={20} />;
    text = t("subRequest.limited");
  } else if (status === "throttled") {
    text = t("common.rateLimited");
  } else if (status === "error") {
    text = t("subRequest.error");
  }

  const canAsk = !busy && (status === null || status === "error" || status === "throttled");

  return (
    <div className="mb-4 flex w-full max-w-[80rem] flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white">{icon}</span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white sm:text-base">{title}</p>
          {text && <p className="text-xs text-white/60 sm:text-sm">{text}</p>}
        </div>
      </div>

      {canAsk &&
        (isSignedIn ? (
          <button
            type="button"
            onClick={request}
            className="shrink-0 cursor-pointer rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-neutral-900 transition-colors hover:bg-white/85"
          >
            {t("subRequest.button")}
          </button>
        ) : (
          <Link
            href={`/sign-in?redirect_url=${encodeURIComponent(pathname)}`}
            className="shrink-0 rounded-full bg-white px-5 py-2.5 text-center text-sm font-semibold text-neutral-900 transition-colors hover:bg-white/85"
          >
            {t("subRequest.signIn")}
          </Link>
        ))}
    </div>
  );
}
