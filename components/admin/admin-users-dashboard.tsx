"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Loader } from "@/components/ui/loader";
import { AdminNav, FeedLine, KIND, PROVIDER, Tile, ago, dateTime, number, type FeedEvent } from "@/components/admin/admin-shared";

type ClerkInfo = { lastSignInAt: number | null; lastActiveAt: number | null; createdAt: number; providers: string[]; banned: boolean } | null;
type UserRow = {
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
  clerk: ClerkInfo;
};
type Totals = Record<string, number>;
type Data = { totals: Totals; feed: FeedEvent[]; users: UserRow[]; checked: string };

type Sort = "activity" | "registered" | "plays" | "views";

/** Latest of our own activity and Clerk's "last active". */
function lastSeen(user: UserRow) {
  const ours = user.lastActivity ? Date.parse(user.lastActivity) : 0;
  return Math.max(ours, user.clerk?.lastActiveAt ?? 0, user.clerk?.lastSignInAt ?? 0) || null;
}

/**
 * Admin only: /admin/users — who uses the site and what they do. Totals,
 * every user (searchable, sortable, click for everything about them) and the
 * latest activity of everyone. /api/admin/users checks the caller.
 */
export function AdminUsersDashboard() {
  const [state, setState] = useState<{ status: "loading" } | { status: "forbidden" } | { status: "error" } | { status: "ok"; data: Data }>({ status: "loading" });
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("activity");
  const [kind, setKind] = useState<string>("all");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/users", { cache: "no-store" });
      if (response.status === 403) return setState({ status: "forbidden" });
      if (!response.ok) return setState({ status: "error" });
      setState({ status: "ok", data: (await response.json()) as Data });
    } catch {
      setState({ status: "error" });
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load
    void load();
  }, [load]);

  const users = useMemo(() => {
    if (state.status !== "ok") return [];
    const needle = query.trim().toLowerCase();
    const list = state.data.users.filter((user) => !needle || `${user.name} ${user.email}`.toLowerCase().includes(needle));
    const by: Record<Sort, (user: UserRow) => number> = {
      activity: (user) => lastSeen(user) ?? 0,
      registered: (user) => Date.parse(user.createdAt),
      plays: (user) => user.plays,
      views: (user) => user.views,
    };
    return [...list].sort((a, b) => by[sort](b) - by[sort](a));
  }, [state, query, sort]);

  const feed = useMemo(() => (state.status === "ok" ? state.data.feed.filter((event) => kind === "all" || event.kind === kind) : []), [state, kind]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  return (
    <div className="mx-auto max-w-[100rem] px-4 pt-6 pb-16 sm:px-6">
      <AdminNav />
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">Потребители</h1>
          <p className="mt-1 text-sm text-foreground/55">Кой какво гледа, запазва и харесва, с кого е приятел и кога е бил активен.</p>
        </div>
        {state.status === "ok" && (
          <button
            type="button"
            onClick={refresh}
            disabled={refreshing}
            className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm font-medium text-foreground/80 transition hover:bg-white/10 disabled:opacity-50"
          >
            {refreshing ? "Обновява се…" : "Обнови"}
          </button>
        )}
      </div>

      {state.status === "loading" && <Loader className="min-h-[40vh]" />}
      {state.status === "forbidden" && <p className="px-4 py-24 text-center text-foreground/55">Тази страница не е достъпна.</p>}
      {state.status === "error" && <p className="px-4 py-24 text-center text-foreground/55">Услугата за потребители не отговори (може би се събужда). Опитай пак след малко.</p>}
      {state.status === "ok" && (
        <>
          <Totals totals={state.data.totals} />

          <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <section className="min-w-0 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-foreground">Всички потребители · {users.length}</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="relative">
                    <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-foreground/40" />
                    <input
                      type="search"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="Име или имейл…"
                      className="w-52 rounded-full border border-white/10 bg-white/[0.05] py-2 pr-3 pl-8 text-sm text-foreground outline-none placeholder:text-foreground/35 focus:border-white/30"
                    />
                  </label>
                  <select
                    value={sort}
                    onChange={(event) => setSort(event.target.value as Sort)}
                    className="rounded-full border border-white/10 bg-neutral-900 px-3 py-2 text-sm text-foreground outline-none"
                  >
                    <option value="activity">Последна активност</option>
                    <option value="registered">Най-нови регистрации</option>
                    <option value="plays">Най-много гледане</option>
                    <option value="views">Най-много отворени</option>
                  </select>
                </div>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead>
                    <tr className="text-left text-xs text-foreground/45 uppercase">
                      <th className="py-2 pr-3 font-medium">Потребител</th>
                      <th className="py-2 pr-3 font-medium">Регистриран</th>
                      <th className="py-2 pr-3 font-medium">Последно</th>
                      <th className="py-2 pr-2 text-right font-medium" title="Отворени заглавия">👁</th>
                      <th className="py-2 pr-2 text-right font-medium" title="Пуснати (с прогрес)">▶</th>
                      <th className="py-2 pr-2 text-right font-medium" title="Запазени">🔖</th>
                      <th className="py-2 pr-2 text-right font-medium" title="Харесани">❤</th>
                      <th className="py-2 text-right font-medium" title="Приятели">👥</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((user) => {
                      const seen = lastSeen(user);
                      return (
                        <tr key={user.clerkId} className="border-t border-white/5 transition hover:bg-white/[0.03]">
                          <td className="py-2.5 pr-3">
                            <Link href={`/admin/users/${encodeURIComponent(user.clerkId)}`} className="flex items-center gap-3">
                              <Avatar src={user.image} name={user.name || user.email} size={34} />
                              <span className="min-w-0">
                                <span className="flex items-center gap-2 font-semibold text-foreground">
                                  <span className="truncate">{user.name || "—"}</span>
                                  {user.watchingNow && (
                                    <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[0.625rem] font-bold text-emerald-300" title={user.watchingNow}>
                                      ● гледа сега
                                    </span>
                                  )}
                                </span>
                                <span className="block truncate text-xs text-foreground/50">
                                  {user.email}
                                  {user.clerk?.providers.length ? ` · ${user.clerk.providers.map((p) => PROVIDER[p] ?? p).join(", ")}` : ""}
                                </span>
                              </span>
                            </Link>
                          </td>
                          <td className="py-2.5 pr-3 whitespace-nowrap text-foreground/70" title={dateTime(user.createdAt)}>
                            {ago(user.createdAt)}
                          </td>
                          <td className="py-2.5 pr-3 whitespace-nowrap text-foreground/70" title={seen ? dateTime(seen) : ""}>
                            {ago(seen)}
                          </td>
                          <td className="py-2.5 pr-2 text-right tabular-nums text-foreground/80">{user.views}</td>
                          <td className="py-2.5 pr-2 text-right tabular-nums text-foreground/80">
                            {user.plays}
                            {user.finished > 0 && <span className="text-emerald-300/80"> ({user.finished}✓)</span>}
                          </td>
                          <td className="py-2.5 pr-2 text-right tabular-nums text-foreground/80">{user.watchlist}</td>
                          <td className="py-2.5 pr-2 text-right tabular-nums text-foreground/80">{user.likes}</td>
                          <td className="py-2.5 text-right tabular-nums text-foreground/80">{user.friends}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="min-w-0 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-foreground">Последна активност</h2>
                <select
                  value={kind}
                  onChange={(event) => setKind(event.target.value)}
                  className="rounded-full border border-white/10 bg-neutral-900 px-3 py-1.5 text-sm text-foreground outline-none"
                >
                  <option value="all">Всичко</option>
                  {Object.entries(KIND).map(([value, meta]) => (
                    <option key={value} value={value}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </div>
              <ul className="mt-2 max-h-[70vh] divide-y divide-white/5 overflow-y-auto pr-1">
                {feed.map((event, index) => (
                  <FeedLine key={`${event.at}-${event.kind}-${index}`} event={event} />
                ))}
                {feed.length === 0 && <li className="py-6 text-center text-sm text-foreground/50">Няма активност от този вид.</li>}
              </ul>
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function Totals({ totals }: { totals: Totals }) {
  return (
    <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      <Tile label="Потребители" value={number(totals.users)} hint={`+${number(totals.new24h)} за 24 ч · +${number(totals.new7d)} за 7 д`} accent />
      <Tile label="Активни" value={number(totals.active24h)} hint={`за 24 ч · ${number(totals.active7d)} за 7 д`} />
      <Tile label="Гледат сега" value={number(totals.watchingNow)} hint="плейър в последните 3 мин" />
      <Tile label="Пуснати" value={number(totals.plays)} hint={`${number(totals.finished)} изгледани докрай · ${number(totals.views)} отворени`} />
      <Tile label="Запазени / ❤" value={`${number(totals.watchlist)} / ${number(totals.likes)}`} hint={`${number(totals.playlists)} плейлиста`} />
      <Tile label="Приятелства" value={number(totals.friendships)} hint={`${number(totals.pendingInvites)} чакащи покани`} />
    </div>
  );
}
