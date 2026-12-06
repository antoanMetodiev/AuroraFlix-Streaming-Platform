"use client";

import { useEffect, useState } from "react";
import { Clock, X } from "lucide-react";
import { onRateLimited } from "@/lib/rate-limit-notice";
import { useTranslation } from "@/lib/i18n/locale-context";

/**
 * One notice, bottom-centre, whenever an /api/* call hits the per-IP limit
 * (lib/rate-limit.ts): what happened, that it counts the whole connection
 * (others on the same network count too), and a live countdown. Hides
 * itself when the wait is over. Mounted once from SiteHeader.
 */
export function RateLimitToast() {
  const { t } = useTranslation();
  const [until, setUntil] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(
    () =>
      onRateLimited((seconds) => {
        const end = Date.now() + seconds * 1000;
        setNow(Date.now());
        // A later limit can only push the end out, never pull it in.
        setUntil((previous) => (previous && previous > end ? previous : end));
      }),
    []
  );

  useEffect(() => {
    if (until === null) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= until) setUntil(null);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [until]);

  if (until === null) return null;
  const seconds = Math.max(1, Math.ceil((until - now) / 1000));

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-28 z-50 mx-auto flex max-w-md items-start gap-3 rounded-2xl border border-white/10 bg-neutral-900/95 p-4 text-white shadow-[0_12px_40px_-8px_rgba(0,0,0,0.7)] md:bottom-8"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10">
        <Clock size={18} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{t("rateLimit.title")}</p>
        <p className="mt-1 text-xs leading-relaxed text-white/70">{t("rateLimit.body")}</p>
        <p className="mt-2 text-xs font-semibold text-white">{t("rateLimit.retryIn", { seconds })}</p>
      </div>
      <button
        type="button"
        onClick={() => setUntil(null)}
        aria-label={t("rateLimit.close")}
        className="shrink-0 rounded-full p-1 text-white/60 transition-colors hover:text-white"
      >
        <X size={16} />
      </button>
    </div>
  );
}
