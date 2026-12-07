"use client";

import Link from "@/components/ui/link";
import { usePathname } from "next/navigation";
import { Bookmark, Eye, Heart, ListPlus, ListVideo, Play, UserPlus, Users } from "lucide-react";
import { getMovieSlug, tmdbImage } from "@/lib/tmdb";
import { AdminToolsSwitch } from "@/components/admin/admin-tools-switch";

/** Links between the admin pages. */
export function AdminNav() {
  const pathname = usePathname();
  const links = [
    { href: "/admin/users", label: "Потребители" },
    { href: "/admin/analytics", label: "Аналитика" },
    { href: "/admin/actors", label: "Преводи" },
    { href: "/admin/cloudflare", label: "Cloudflare" },
    { href: "/admin/oracle", label: "Oracle" },
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-2 rounded-full border border-violet-300/30 bg-violet-500/15 px-3 py-1 text-xs font-bold tracking-wide text-violet-200 uppercase">🛠 Админ</span>
      {links.map((link) => {
        const active = pathname?.startsWith(link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition ${active ? "bg-white text-neutral-900" : "border border-white/10 text-foreground/70 hover:text-foreground"}`}
          >
            {link.label}
          </Link>
        );
      })}
      <AdminToolsSwitch className="ml-auto text-foreground/70" />
    </div>
  );
}

export const number = (value: number | null | undefined) => (value ?? 0).toLocaleString("bg-BG");

const relative = new Intl.RelativeTimeFormat("bg", { numeric: "auto" });

/** "преди 5 минути" / "вчера" … */
export function ago(value: string | number | null | undefined) {
  if (value == null) return "—";
  const time = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(time)) return "—";
  const seconds = Math.round((time - Date.now()) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return relative.format(seconds, "second");
  if (abs < 3600) return relative.format(Math.round(seconds / 60), "minute");
  if (abs < 86400) return relative.format(Math.round(seconds / 3600), "hour");
  if (abs < 86400 * 30) return relative.format(Math.round(seconds / 86400), "day");
  return new Date(time).toLocaleDateString("bg-BG", { day: "numeric", month: "short", year: "numeric" });
}

export function dateTime(value: string | number | null | undefined) {
  if (value == null) return "—";
  const time = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(time)) return String(value);
  return new Date(time).toLocaleString("bg-BG", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export const isSeriesType = (type?: string | null) => /^(series|tv|tv-show)$/i.test(type ?? "");

/** Link to a title's details page from the bits the user tables store. */
export function titleHref(type: string | undefined, tmdbId: string | undefined, title: string | undefined) {
  if (!tmdbId) return null;
  return isSeriesType(type) ? `/series/${tmdbId}` : `/movies/${getMovieSlug({ title: title ?? "movie", tmdbId })}`;
}

export function poster(path?: string | null) {
  return tmdbImage(path ?? null, "w342");
}

export type FeedEvent = {
  at: string;
  kind: string;
  clerkId: string;
  name: string;
  image?: string;
  title?: string;
  type?: string;
  tmdbId?: string;
  detail?: string;
  other?: string;
};

export const KIND: Record<string, { label: string; verb: string; Icon: typeof Eye; tone: string }> = {
  registered: { label: "Регистрации", verb: "се регистрира", Icon: UserPlus, tone: "text-emerald-300" },
  viewed: { label: "Отворени", verb: "отвори", Icon: Eye, tone: "text-sky-300" },
  watched: { label: "Гледане", verb: "гледа", Icon: Play, tone: "text-violet-300" },
  saved: { label: "Запазени", verb: "запази", Icon: Bookmark, tone: "text-amber-300" },
  liked: { label: "Харесани", verb: "хареса", Icon: Heart, tone: "text-rose-300" },
  playlist: { label: "Плейлисти", verb: "създаде плейлист", Icon: ListVideo, tone: "text-cyan-300" },
  playlistItem: { label: "В плейлист", verb: "добави в плейлист", Icon: ListPlus, tone: "text-cyan-300" },
  friends: { label: "Приятели", verb: "стана приятел с", Icon: Users, tone: "text-lime-300" },
  request: { label: "Покани", verb: "покани за приятел", Icon: UserPlus, tone: "text-lime-300" },
};

/** One line of the activity feed. */
export function FeedLine({ event, showUser = true }: { event: FeedEvent; showUser?: boolean }) {
  const meta = KIND[event.kind] ?? KIND.viewed;
  const href = titleHref(event.type, event.tmdbId, event.title);
  const finished = event.detail === "finished";
  return (
    <li className="flex items-start gap-3 py-2.5">
      <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/[0.06] ${meta.tone}`}>
        <meta.Icon size={14} />
      </span>
      <div className="min-w-0 flex-1 text-sm leading-snug">
        {showUser && (
          <Link href={`/admin/users/${encodeURIComponent(event.clerkId)}`} className="font-semibold text-foreground hover:underline">
            {event.name}
          </Link>
        )}{" "}
        <span className="text-foreground/60">{meta.verb}</span>{" "}
        {event.kind === "playlistItem" && event.detail ? <span className="text-foreground/60">„{event.detail}“: </span> : null}
        {event.title &&
          (href ? (
            <Link href={href} className="font-medium text-foreground/90 hover:underline">
              {event.title}
            </Link>
          ) : (
            <span className="font-medium text-foreground/90">{event.title}</span>
          ))}
        {event.other && <span className="font-medium text-foreground/90">{event.other}</span>}
        {event.kind === "watched" && event.detail && (
          <span className={`ml-1.5 rounded-md px-1.5 py-0.5 text-[0.6875rem] font-semibold ${finished ? "bg-emerald-500/15 text-emerald-300" : "bg-white/[0.06] text-foreground/60"}`}>
            {finished ? "✓ изгледано" : event.detail}
          </span>
        )}
        {event.kind === "playlist" && event.detail && <span className="ml-1.5 text-xs text-foreground/45">({event.detail === "public" ? "публичен" : "личен"})</span>}
      </div>
      <time className="shrink-0 text-xs text-foreground/40 tabular-nums" title={dateTime(event.at)}>
        {ago(event.at)}
      </time>
    </li>
  );
}

export function Tile({ label, value, hint, accent }: { label: string; value: string; hint?: string; accent?: boolean }) {
  return (
    <div className={`rounded-2xl border p-4 ${accent ? "border-violet-300/30 bg-violet-500/10" : "border-white/10 bg-white/[0.03]"}`}>
      <p className="text-xs font-medium tracking-wide text-foreground/50 uppercase">{label}</p>
      <p className="mt-1 font-display text-2xl font-semibold text-foreground tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-foreground/50 tabular-nums">{hint}</p>}
    </div>
  );
}

export const PROVIDER: Record<string, string> = { google: "Google", email: "Имейл", facebook: "Facebook", apple: "Apple", github: "GitHub" };
