"use client";

import { useEffect, useState } from "react";
import Link from "@/components/ui/link";
import Image from "next/image";
import { ArrowLeft } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Loader } from "@/components/ui/loader";
import { AdminNav, FeedLine, PROVIDER, ago, dateTime, isSeriesType, number, poster, titleHref, type FeedEvent } from "@/components/admin/admin-shared";
import { BigStat, Summary, byDay, plural, type Tone } from "@/components/admin/admin-ui";

type Item = { at: string; title: string; type?: string; tmdbId?: string; poster?: string; rating?: string; key?: string; seconds?: number; duration?: number; finished?: boolean };
type Person = { clerkId: string; name: string; email: string; image?: string; since: string; way?: string };
type Playlist = { id: string; name: string; isPublic: boolean; createdAt: string; items: Item[] };
type Comment = { id: string; text: string; createdAt: string; rating: number | null; title: string; tmdbId: string; likes: number; dislikes: number };
type Reaction = { type: string; createdAt: string; comment: string; author: string; title: string; tmdbId: string };
type Comments = { comments: Comment[]; reactions: Reaction[] } | null;
type Detail = {
  clerkId: string;
  name: string;
  email: string;
  image: string;
  createdAt: string;
  lastActivity: string | null;
  views: number;
  plays: number;
  finished: number;
  watchlist: number;
  likes: number;
  playlists: number;
  friends: number;
  watchingNow?: string;
  subscription: string;
  viewed: Item[];
  progress: Item[];
  watchlistItems: Item[];
  liked: Item[];
  playlistsList: Playlist[];
  friendsList: Person[];
  requests: Person[];
  activity: FeedEvent[];
  clerk: { lastSignInAt: number | null; lastActiveAt: number | null; createdAt: number; providers: string[]; banned: boolean } | null;
  comments: { movies: Comments; series: Comments };
};

type Tab = "activity" | "watched" | "viewed" | "watchlist" | "liked" | "playlists" | "friends" | "comments";

/** Admin only: /admin/users/[id] — everything stored about one user. */
export function AdminUserDetail({ id }: { id: string }) {
  const [state, setState] = useState<{ status: "loading" } | { status: "forbidden" } | { status: "missing" } | { status: "ok"; data: Detail }>({ status: "loading" });
  const [tab, setTab] = useState<Tab>("activity");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/admin/users/${encodeURIComponent(id)}`, { cache: "no-store" })
      .then(async (response) => {
        if (cancelled) return;
        if (response.status === 403) return setState({ status: "forbidden" });
        if (!response.ok) return setState({ status: "missing" });
        setState({ status: "ok", data: (await response.json()) as Detail });
      })
      .catch(() => !cancelled && setState({ status: "missing" }));
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (state.status === "loading") return <Shell><Loader className="min-h-[40vh]" /></Shell>;
  if (state.status === "forbidden") return <Shell><p className="py-24 text-center text-foreground/55">Тази страница не е достъпна.</p></Shell>;
  if (state.status === "missing") return <Shell><p className="py-24 text-center text-foreground/55">Няма такъв потребител или услугата не отговори.</p></Shell>;

  const d = state.data;
  const comments = [...(d.comments.movies?.comments ?? []).map((c) => ({ ...c, type: "movie" })), ...(d.comments.series?.comments ?? []).map((c) => ({ ...c, type: "series" }))].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );
  const reactions = [...(d.comments.movies?.reactions ?? []).map((r) => ({ ...r, kind: "movie" })), ...(d.comments.series?.reactions ?? []).map((r) => ({ ...r, kind: "series" }))];
  const seen = Math.max(d.lastActivity ? Date.parse(d.lastActivity) : 0, d.clerk?.lastActiveAt ?? 0, d.clerk?.lastSignInAt ?? 0) || null;

  const tabs: { value: Tab; label: string; count: number; explain: string }[] = [
    { value: "activity", label: "📡 Какво е правил", count: d.activity.length, explain: "Всичко, което е направил на сайта, най-новото най-горе." },
    { value: "watched", label: "▶️ Гледал", count: d.progress.length, explain: "Пуснатите филми и епизоди. Лентата под картинката показва докъде е стигнал (зелено = изгледано докрай)." },
    { value: "viewed", label: "👁 Отварял", count: d.viewed.length, explain: "Страници на филми и сериали, които е отварял (без значение дали е пуснал)." },
    { value: "watchlist", label: "🔖 Запазил", count: d.watchlistItems.length, explain: "Неща, които е запазил, за да ги гледа по-късно." },
    { value: "liked", label: "❤️ Харесал", count: d.liked.length, explain: "Заглавия, на които е натиснал сърчицето." },
    { value: "playlists", label: "📂 Плейлисти", count: d.playlistsList.length, explain: "Списъците, които си е направил, и какво има в тях." },
    { value: "friends", label: "👥 Приятели", count: d.friendsList.length + d.requests.length, explain: "Приятелите му и поканите, които чакат отговор." },
    { value: "comments", label: "💬 Коментари", count: comments.length + reactions.length, explain: "Какво е писал под филми и сериали и кои чужди коментари е харесал / нехаресал." },
  ];
  const current = tabs.find((x) => x.value === tab);

  return (
    <Shell>
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <Avatar src={d.image} name={d.name || d.email} size={72} />
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-3 font-display text-3xl font-semibold tracking-tight text-foreground">
            {d.name || "—"}
            {d.watchingNow && <span className="rounded-full bg-emerald-500/15 px-3 py-1 font-sans text-xs font-bold text-emerald-300">● гледа сега: {d.watchingNow}</span>}
            {d.clerk?.banned && <span className="rounded-full bg-red-500/15 px-3 py-1 font-sans text-xs font-bold text-red-300">блокиран</span>}
          </h1>
          <p className="mt-1 text-sm text-foreground/60">
            {d.email}
            {d.clerk?.providers.length ? ` · вход с ${d.clerk.providers.map((p) => PROVIDER[p] ?? p).join(", ")}` : ""}
            {d.subscription ? ` · ${d.subscription}` : ""}
          </p>
          <p className="mt-1 text-sm text-foreground/60">
            📅 Регистриран {dateTime(d.createdAt)} · 🔑 последно влизане {d.clerk?.lastSignInAt ? dateTime(d.clerk.lastSignInAt) : "—"} · 🕒 последно действие {ago(seen)}
          </p>
          <p className="mt-0.5 font-mono text-[0.6875rem] text-foreground/30">{d.clerkId}</p>
        </div>
      </div>

      <div className="mt-6">
        <Summary title={`Накратко за ${d.name || "този човек"}`} items={personSummary(d, seen, comments.length)} />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
        <BigStat emoji="▶️" label="Пуснал" value={number(d.plays)} explain={`${number(d.finished)} изгледани докрай`} accent />
        <BigStat emoji="👁" label="Отварял" value={number(d.views)} explain="страници на филми/сериали" />
        <BigStat emoji="🔖" label="Запазил" value={number(d.watchlist)} explain="за гледане по-късно" />
        <BigStat emoji="❤️" label="Харесал" value={number(d.likes)} />
        <BigStat emoji="📂" label="Плейлисти" value={number(d.playlists)} />
        <BigStat emoji="👥" label="Приятели" value={number(d.friends)} />
        <BigStat emoji="💬" label="Коментари" value={number(comments.length)} explain={`+ ${number(reactions.length)} реакции на чужди`} />
      </div>

      <div className="mt-8 flex flex-wrap gap-1 rounded-2xl border border-white/10 bg-white/[0.03] p-1">
        {tabs.map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => setTab(t.value)}
            className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition ${tab === t.value ? "bg-white text-neutral-900" : "text-foreground/70 hover:text-foreground"}`}
          >
            {t.label} <span className={tab === t.value ? "text-neutral-500" : "text-foreground/40"}>{t.count}</span>
          </button>
        ))}
      </div>

      <section className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
        {current && <p className="mb-4 rounded-lg bg-white/[0.04] px-3 py-2 text-[0.8125rem] text-foreground/65">💡 {current.explain}</p>}
        {tab === "activity" &&
          (d.activity.length === 0 ? (
            <Empty />
          ) : (
            <div className="space-y-4">
              {byDay(d.activity, (event) => event.at).map((group) => (
                <div key={group.day}>
                  <p className="py-1 text-xs font-bold tracking-wide text-foreground/55 uppercase">{group.day}</p>
                  <ul className="divide-y divide-white/5">
                    {group.items.map((event, index) => (
                      <FeedLine key={`${event.at}-${index}`} event={event} showUser={false} />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ))}
        {tab === "watched" && <ItemGrid items={d.progress} progress />}
        {tab === "viewed" && <ItemGrid items={d.viewed} />}
        {tab === "watchlist" && <ItemGrid items={d.watchlistItems} />}
        {tab === "liked" && <ItemGrid items={d.liked} />}
        {tab === "playlists" &&
          (d.playlistsList.length === 0 ? (
            <Empty />
          ) : (
            <div className="space-y-6">
              {d.playlistsList.map((playlist) => (
                <div key={playlist.id}>
                  <h3 className="mb-3 text-base font-semibold text-foreground">
                    {playlist.name} <span className="text-xs font-normal text-foreground/45">· {playlist.isPublic ? "публичен" : "личен"} · създаден {dateTime(playlist.createdAt)}</span>
                  </h3>
                  <ItemGrid items={playlist.items} />
                </div>
              ))}
            </div>
          ))}
        {tab === "friends" && (
          <div className="grid gap-6 lg:grid-cols-2">
            <PeopleList title="Приятели" people={d.friendsList} />
            <PeopleList title="Покани (чакащи)" people={d.requests} />
          </div>
        )}
        {tab === "comments" && (
          <div className="space-y-6">
            <div>
              <h3 className="mb-2 text-base font-semibold text-foreground">Коментари</h3>
              {comments.length === 0 ? (
                <Empty />
              ) : (
                <ul className="divide-y divide-white/5">
                  {comments.map((comment) => {
                    const href = titleHref(comment.type, comment.tmdbId, comment.title);
                    return (
                      <li key={comment.id} className="py-3 text-sm">
                        <p className="text-foreground/90">„{comment.text}“</p>
                        <p className="mt-1 text-xs text-foreground/45">
                          {href ? (
                            <Link href={href} className="hover:underline">
                              {comment.title}
                            </Link>
                          ) : (
                            comment.title
                          )}{" "}
                          · {dateTime(comment.createdAt)} · 👍 {comment.likes} 👎 {comment.dislikes}
                          {comment.rating != null ? ` · оценка ${comment.rating}` : ""}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <div>
              <h3 className="mb-2 text-base font-semibold text-foreground">Реакции на чужди коментари</h3>
              {reactions.length === 0 ? (
                <Empty />
              ) : (
                <ul className="divide-y divide-white/5">
                  {reactions.map((reaction, index) => (
                    <li key={index} className="py-2.5 text-sm text-foreground/80">
                      {reaction.type === "LIKE" ? "👍" : "👎"} на {reaction.author}: „{reaction.comment}“ <span className="text-xs text-foreground/45">· {reaction.title} · {dateTime(reaction.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </section>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-[100rem] px-4 pt-6 pb-16 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <AdminNav />
        <Link href="/admin/users" className="inline-flex items-center gap-1.5 text-sm text-foreground/60 hover:text-foreground">
          <ArrowLeft size={15} /> Всички потребители
        </Link>
      </div>
      {children}
    </div>
  );
}

function Empty() {
  return <p className="py-6 text-center text-sm text-foreground/50">Няма нищо тук.</p>;
}

function ItemGrid({ items, progress }: { items: Item[]; progress?: boolean }) {
  if (items.length === 0) return <Empty />;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
      {items.map((item, index) => {
        const href = titleHref(item.type, item.tmdbId, item.title);
        const src = poster(item.poster);
        const share = item.duration ? Math.min(100, ((item.seconds ?? 0) / item.duration) * 100) : 0;
        const episode = item.key?.startsWith("tv:") ? item.key.split(":").slice(2) : null;
        const body = (
          <>
            <div className="relative aspect-[2/3] overflow-hidden rounded-xl bg-white/[0.05]">
              {src && <Image src={src} alt="" fill sizes="160px" className={`object-cover ${progress ? "object-center" : ""}`} unoptimized />}
              <span className="absolute top-1.5 left-1.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[0.625rem] font-bold text-white/85">
                {isSeriesType(item.type) ? (episode ? `С${episode[0]} Е${episode[1]}` : "Сериал") : "Филм"}
              </span>
              {progress && (
                <div className="absolute right-0 bottom-0 left-0 h-1.5 bg-black/60">
                  <div className={`h-full ${item.finished ? "bg-emerald-400" : "bg-violet-400"}`} style={{ width: `${item.finished ? 100 : share}%` }} />
                </div>
              )}
            </div>
            <p className="mt-1.5 line-clamp-2 text-xs font-semibold text-foreground/90">{item.title || "—"}</p>
            <p className="text-[0.6875rem] text-foreground/45">
              {progress
                ? item.finished
                  ? "✓ изгледано"
                  : `${Math.round((item.seconds ?? 0) / 60)} / ${item.duration ? Math.round(item.duration / 60) : "?"} мин`
                : item.rating
                  ? `★ ${item.rating}`
                  : ""}
              {" · "}
              <span title={dateTime(item.at)}>{ago(item.at)}</span>
            </p>
          </>
        );
        return href ? (
          <Link key={`${item.key ?? item.tmdbId}-${index}`} href={href} className="group block">
            {body}
          </Link>
        ) : (
          <div key={`${item.key ?? item.tmdbId}-${index}`}>{body}</div>
        );
      })}
    </div>
  );
}

function PeopleList({ title, people }: { title: string; people: Person[] }) {
  return (
    <div>
      <h3 className="mb-2 text-base font-semibold text-foreground">
        {title} <span className="text-foreground/45">{people.length}</span>
      </h3>
      {people.length === 0 ? (
        <Empty />
      ) : (
        <ul className="divide-y divide-white/5">
          {people.map((person) => (
            <li key={`${person.clerkId}-${person.way ?? ""}`}>
              <Link href={`/admin/users/${encodeURIComponent(person.clerkId)}`} className="flex items-center gap-3 py-2.5 hover:opacity-90">
                <Avatar src={person.image} name={person.name || person.email} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-foreground">{person.name || "—"}</span>
                  <span className="block truncate text-xs text-foreground/50">{person.email}</span>
                </span>
                <span className="shrink-0 text-xs text-foreground/45">
                  {person.way === "sent" ? "изпратена · " : person.way === "received" ? "получена · " : ""}
                  {ago(person.since)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function personSummary(d: Detail, seen: number | null, commentCount: number) {
  const name = d.name || "Човекът";
  const items: { tone: Tone; text: React.ReactNode }[] = [];
  const how = d.clerk?.providers.length ? ` с ${d.clerk.providers.map((p) => PROVIDER[p] ?? p).join(" и ")}` : "";
  items.push({ tone: "info", text: <>{name} се регистрира <b>{ago(d.createdAt)}</b>{how}.</> });
  if (d.watchingNow) items.push({ tone: "good", text: <>В момента гледа <b>„{d.watchingNow}“</b>.</> });
  else if (seen) {
    const days = (Date.now() - seen) / 86_400_000;
    items.push({ tone: days < 7 ? "good" : days < 30 ? "warn" : "bad", text: <>За последно е бил тук <b>{ago(seen)}</b>{days >= 30 ? " — отдавна не е идвал." : "."}</> });
  }
  if (d.plays) items.push({ tone: "good", text: <>Пуснал е <b>{plural(d.plays, "заглавие", "заглавия")}</b>{d.finished ? <>, от тях <b>{d.finished}</b> е изгледал докрай</> : ", но нищо не е изгледал докрай"}.</> });
  else items.push({ tone: "warn", text: <>Още не е пуснал нищо да гледа.</> });
  const last = d.progress[0];
  if (last) items.push({ tone: "info", text: <>Последно гледа <b>„{last.title}“</b> ({ago(last.at)}).</> });
  const extras = [d.watchlist ? plural(d.watchlist, "запазено", "запазени") : "", d.likes ? plural(d.likes, "харесано", "харесани") : "", d.friends ? plural(d.friends, "приятел", "приятели") : "", commentCount ? plural(commentCount, "коментар", "коментара") : ""].filter(Boolean);
  if (extras.length) items.push({ tone: "info", text: <>Има {extras.join(", ")}.</> });
  if (d.clerk?.banned) items.push({ tone: "bad", text: <>Профилът е <b>блокиран</b>.</> });
  return items;
}
