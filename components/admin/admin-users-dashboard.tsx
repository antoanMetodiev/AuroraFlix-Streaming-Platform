"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "@/components/ui/link";
import { Search } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Loader } from "@/components/ui/loader";
import { AdminNav, FeedLine, KIND, PROVIDER, ago, dateTime, number, type FeedEvent } from "@/components/admin/admin-shared";
import { BigStat, PageIntro, Panel, Section, Summary, byDay, plural, type Tone } from "@/components/admin/admin-ui";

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
type Filter = "all" | "now" | "today" | "week" | "sleeping" | "never";

const DAY = 86_400_000;

/** Latest of our own activity and Clerk's "last active". */
function lastSeen(user: UserRow) {
  const ours = user.lastActivity ? Date.parse(user.lastActivity) : 0;
  return Math.max(ours, user.clerk?.lastActiveAt ?? 0, user.clerk?.lastSignInAt ?? 0) || null;
}

/** 🟢 / 🟡 / 🟠 / ⚪ with a word — how recently someone was here. */
function presence(user: UserRow): { dot: string; word: string; cls: string } {
  if (user.watchingNow) return { dot: "🟢", word: "гледа сега", cls: "bg-emerald-500/15 text-emerald-200" };
  const seen = lastSeen(user);
  const age = seen ? Date.now() - seen : Infinity;
  if (age < DAY) return { dot: "🟢", word: "активен днес", cls: "bg-emerald-500/10 text-emerald-200/90" };
  if (age < 7 * DAY) return { dot: "🟡", word: "тази седмица", cls: "bg-amber-500/10 text-amber-200/90" };
  if (age < 30 * DAY) return { dot: "🟠", word: "този месец", cls: "bg-orange-500/10 text-orange-200/90" };
  return { dot: "⚪", word: "отдавна не е идвал", cls: "bg-white/[0.06] text-foreground/55" };
}

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "Всички" },
  { value: "now", label: "🟢 Гледат сега" },
  { value: "today", label: "Активни днес" },
  { value: "week", label: "Тази седмица" },
  { value: "sleeping", label: "Не са идвали 30+ дни" },
  { value: "never", label: "Никога не са пускали нищо" },
];

function matches(user: UserRow, filter: Filter) {
  const seen = lastSeen(user);
  const age = seen ? Date.now() - seen : Infinity;
  switch (filter) {
    case "now":
      return Boolean(user.watchingNow);
    case "today":
      return age < DAY;
    case "week":
      return age < 7 * DAY;
    case "sleeping":
      return age >= 30 * DAY;
    case "never":
      return user.plays === 0;
    default:
      return true;
  }
}

/**
 * Admin only: /admin/users — who uses the site and what they do, written so
 * anyone can read it: a summary in sentences, big numbers that say what they
 * count, every user with a plain "active today / this week / long ago" mark,
 * and the latest activity grouped by day. /api/admin/users checks the caller.
 */
export function AdminUsersDashboard() {
  const [state, setState] = useState<{ status: "loading" } | { status: "forbidden" } | { status: "error" } | { status: "ok"; data: Data }>({ status: "loading" });
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("activity");
  const [filter, setFilter] = useState<Filter>("all");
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
    const list = state.data.users.filter((user) => matches(user, filter) && (!needle || `${user.name} ${user.email}`.toLowerCase().includes(needle)));
    const by: Record<Sort, (user: UserRow) => number> = {
      activity: (user) => lastSeen(user) ?? 0,
      registered: (user) => Date.parse(user.createdAt),
      plays: (user) => user.plays,
      views: (user) => user.views,
    };
    return [...list].sort((a, b) => by[sort](b) - by[sort](a));
  }, [state, query, sort, filter]);

  const feed = useMemo(() => (state.status === "ok" ? state.data.feed.filter((event) => kind === "all" || event.kind === kind) : []), [state, kind]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  return (
    <div className="mx-auto max-w-[100rem] px-4 pt-6 pb-16 sm:px-6">
      <AdminNav />
      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <PageIntro
          emoji="👤"
          title="Потребители"
          lead="Хората с регистрация в сайта: кой кога е идвал, какво гледа, какво запазва и харесва, с кого е приятел. Натисни някого, за да видиш всичко за него."
          help={
            <>
              <p>
                🟢 <b>активен днес</b> · 🟡 <b>тази седмица</b> · 🟠 <b>този месец</b> · ⚪ <b>отдавна не е идвал</b> — кога човекът е бил на сайта за последно.
              </p>
              <p>
                <b>Отворил</b> = отворил страницата на филм/сериал. <b>Пуснал</b> = натиснал Play и е гледал поне малко. <b>Докрай</b> = изгледал целия филм/епизод.
              </p>
              <p>Над списъка има бутони, с които показваш само част от хората (например само активните днес), и търсачка по име или имейл.</p>
              <p>Тук са само регистрираните. Всички посетители (и тези без регистрация) са в „Аналитика“.</p>
            </>
          }
        />
        {state.status === "ok" && (
          <button
            type="button"
            onClick={refresh}
            disabled={refreshing}
            className="rounded-full border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-medium text-foreground/80 transition hover:bg-white/10 disabled:opacity-50"
          >
            {refreshing ? "⏳ Обновява се…" : "🔄 Обнови"}
          </button>
        )}
      </div>

      {state.status === "loading" && <Loader className="min-h-[40vh]" />}
      {state.status === "forbidden" && <p className="px-4 py-24 text-center text-foreground/55">Тази страница не е достъпна.</p>}
      {state.status === "error" && <p className="px-4 py-24 text-center text-foreground/55">😴 Услугата за потребители не отговори (може би се събужда). Опитай пак след минутка с „Обнови“.</p>}
      {state.status === "ok" && (
        <div className="mt-6 space-y-10">
          <Summary items={summary(state.data)} />

          <Section n={1} emoji="📌" title="Основните числа">
            <Totals totals={state.data.totals} />
          </Section>

          <Section n={2} emoji="👥" title="Всички потребители" lead="Натисни ред, за да отвориш всичко за човека.">
            <div className="flex flex-wrap items-center gap-2">
              {FILTERS.map((f) => {
                const count = state.data.users.filter((user) => matches(user, f.value)).length;
                return (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => setFilter(f.value)}
                    className={`rounded-full px-3.5 py-2 text-sm font-semibold transition ${filter === f.value ? "bg-white text-neutral-900" : "border border-white/10 bg-white/[0.03] text-foreground/70 hover:text-foreground"}`}
                  >
                    {f.label} <span className={filter === f.value ? "text-neutral-500" : "text-foreground/40"}>{count}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative">
                <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-foreground/40" />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Търси по име или имейл…"
                  className="w-64 rounded-full border border-white/10 bg-white/[0.05] py-2.5 pr-3 pl-9 text-sm text-foreground outline-none placeholder:text-foreground/35 focus:border-white/30"
                />
              </label>
              <label className="flex items-center gap-2 text-sm text-foreground/60">
                Подреди по:
                <select value={sort} onChange={(event) => setSort(event.target.value as Sort)} className="rounded-full border border-white/10 bg-neutral-900 px-3 py-2.5 text-sm text-foreground outline-none">
                  <option value="activity">кой е бил най-скоро</option>
                  <option value="registered">кой се е регистрирал най-скоро</option>
                  <option value="plays">кой е пуснал най-много</option>
                  <option value="views">кой е отворил най-много</option>
                </select>
              </label>
              <span className="text-sm text-foreground/50">Показани: {plural(users.length, "човек", "души")}</span>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-white/10 bg-white/[0.03]">
              <table className="w-full min-w-[880px] text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-left text-xs text-foreground/55">
                    <th className="px-4 py-3 font-semibold">Човек</th>
                    <th className="px-3 py-3 font-semibold">Кога е бил тук</th>
                    <th className="px-3 py-3 font-semibold">Регистриран</th>
                    <th className="px-2 py-3 text-right font-semibold">👁 Отворил</th>
                    <th className="px-2 py-3 text-right font-semibold">▶️ Пуснал</th>
                    <th className="px-2 py-3 text-right font-semibold">✅ Докрай</th>
                    <th className="px-2 py-3 text-right font-semibold">🔖 Запазил</th>
                    <th className="px-2 py-3 text-right font-semibold">❤️ Харесал</th>
                    <th className="px-4 py-3 text-right font-semibold">👥 Приятели</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => {
                    const seen = lastSeen(user);
                    const mark = presence(user);
                    const href = `/admin/users/${encodeURIComponent(user.clerkId)}`;
                    return (
                      <tr key={user.clerkId} className="border-t border-white/5 transition hover:bg-white/[0.04]">
                        <td className="px-4 py-3">
                          <Link href={href} className="flex items-center gap-3">
                            <Avatar src={user.image} name={user.name || user.email} size={38} />
                            <span className="min-w-0">
                              <span className="block truncate text-[0.9375rem] font-semibold text-foreground">{user.name || "Без име"}</span>
                              <span className="block truncate text-xs text-foreground/50">
                                {user.email}
                                {user.clerk?.providers.length ? ` · вход с ${user.clerk.providers.map((p) => PROVIDER[p] ?? p).join(", ")}` : ""}
                              </span>
                              {user.watchingNow && <span className="mt-0.5 block truncate text-xs text-emerald-300">▶ гледа: {user.watchingNow}</span>}
                            </span>
                          </Link>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap" title={seen ? dateTime(seen) : ""}>
                          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${mark.cls}`}>
                            {mark.dot} {mark.word}
                          </span>
                          <span className="mt-0.5 block text-xs text-foreground/45">{ago(seen)}</span>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap text-foreground/70" title={dateTime(user.createdAt)}>
                          {ago(user.createdAt)}
                        </td>
                        <Num value={user.views} />
                        <Num value={user.plays} strong />
                        <Num value={user.finished} />
                        <Num value={user.watchlist} />
                        <Num value={user.likes} />
                        <Num value={user.friends} last />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {users.length === 0 && <p className="py-10 text-center text-sm text-foreground/50">Няма хора, които да отговарят на избраното.</p>}
            </div>
          </Section>

          <Section n={3} emoji="📡" title="Какво правят напоследък" lead="Всичко, което регистрираните са правили, най-новото най-горе.">
            <Panel
              title="Последна активност"
              explain="Всеки ред е едно действие: кой, какво направи и кога. Натисни името на човека или на филма, за да го отвориш. Отгоре вдясно можеш да покажеш само един вид действия."
              action={
                <select value={kind} onChange={(event) => setKind(event.target.value)} className="rounded-full border border-white/10 bg-neutral-900 px-3 py-2 text-sm text-foreground outline-none">
                  <option value="all">Покажи: всичко</option>
                  {Object.entries(KIND).map(([value, meta]) => (
                    <option key={value} value={value}>
                      Покажи: {meta.label.toLowerCase()}
                    </option>
                  ))}
                </select>
              }
            >
              <div className="max-h-[75vh] space-y-4 overflow-y-auto pr-1">
                {byDay(feed, (event) => event.at).map((group) => (
                  <div key={group.day}>
                    <p className="sticky top-0 z-[1] bg-neutral-950/90 py-1.5 text-xs font-bold tracking-wide text-foreground/55 uppercase backdrop-blur">{group.day}</p>
                    <ul className="divide-y divide-white/5">
                      {group.items.map((event, index) => (
                        <FeedLine key={`${event.at}-${event.kind}-${index}`} event={event} />
                      ))}
                    </ul>
                  </div>
                ))}
                {feed.length === 0 && <p className="py-6 text-center text-sm text-foreground/50">Няма активност от този вид.</p>}
              </div>
            </Panel>
          </Section>
        </div>
      )}
    </div>
  );
}

function Num({ value, strong, last }: { value: number; strong?: boolean; last?: boolean }) {
  return <td className={`${last ? "px-4" : "px-2"} py-3 text-right tabular-nums ${value === 0 ? "text-foreground/30" : strong ? "font-semibold text-foreground" : "text-foreground/80"}`}>{value}</td>;
}

function summary(data: Data) {
  const t = data.totals;
  const users = data.users;
  const items: { tone: Tone; text: React.ReactNode }[] = [];
  items.push({
    tone: "info",
    text: (
      <>
        Имаш <b>{plural(t.users ?? users.length, "регистриран потребител", "регистрирани потребители")}</b>. Нови: <b>{number(t.new24h)}</b> за последните 24 часа и <b>{number(t.new7d)}</b> за 7 дни.
      </>
    ),
  });
  const watching = users.filter((u) => u.watchingNow);
  if (watching.length) {
    items.push({
      tone: "good",
      text: (
        <>
          В момента гледат <b>{plural(watching.length, "човек", "души")}</b>:{" "}
          {watching.slice(0, 3).map((u, i) => (
            <span key={u.clerkId}>
              {i ? ", " : ""}
              {u.name || u.email} — „{u.watchingNow}“
            </span>
          ))}
          .
        </>
      ),
    });
  } else items.push({ tone: "info", text: <>В момента никой регистриран не гледа.</> });
  items.push({
    tone: (t.active24h ?? 0) > 0 ? "good" : "warn",
    text: (
      <>
        <b>{plural(t.active24h ?? 0, "човек е идвал", "души са идвали")}</b> днес и <b>{number(t.active7d)}</b> през последната седмица.
      </>
    ),
  });
  const top = [...users].sort((a, b) => b.plays - a.plays)[0];
  if (top?.plays) items.push({ tone: "info", text: <>Най-много гледа <b>{top.name || top.email}</b> — пуснал е {plural(top.plays, "заглавие", "заглавия")}{top.finished ? `, ${top.finished} докрай` : ""}.</> });
  const never = users.filter((u) => u.plays === 0).length;
  if (never) items.push({ tone: "warn", text: <>{plural(never, "човек се е регистрирал", "души са се регистрирали")}, но още не {never === 1 ? "е пуснал" : "са пуснали"} нищо.</> });
  const sleeping = users.filter((u) => matches(u, "sleeping")).length;
  if (sleeping) items.push({ tone: "warn", text: <>{plural(sleeping, "човек не е идвал", "души не са идвали")} повече от 30 дни.</> });
  if (t.pendingInvites) items.push({ tone: "info", text: <>Има {plural(t.pendingInvites, "покана за приятелство", "покани за приятелство")}, които още чакат отговор.</> });
  return items;
}

function Totals({ totals }: { totals: Totals }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
      <BigStat emoji="👥" label="Регистрирани" value={number(totals.users)} explain={`Всички с профил. +${number(totals.new24h)} за 24 часа, +${number(totals.new7d)} за 7 дни.`} accent />
      <BigStat emoji="🟢" label="Активни днес" value={number(totals.active24h)} explain={`Идвали през последните 24 часа. За 7 дни: ${number(totals.active7d)}.`} />
      <BigStat emoji="📺" label="Гледат в момента" value={number(totals.watchingNow)} explain="Имат пуснат плейър през последните 3 минути." />
      <BigStat emoji="▶️" label="Пуснати заглавия" value={number(totals.plays)} explain={`Общо от всички. ${number(totals.finished)} изгледани докрай. ${number(totals.views)} отворени страници на филми/сериали.`} />
      <BigStat emoji="🔖" label="Запазени и харесани" value={`${number(totals.watchlist)} / ${number(totals.likes)}`} explain={`${number(totals.watchlist)} запазени за после, ${number(totals.likes)} харесани, ${number(totals.playlists)} плейлиста.`} />
      <BigStat emoji="🤝" label="Приятелства" value={number(totals.friendships)} explain={`Двойки приятели. ${number(totals.pendingInvites)} покани чакат отговор.`} />
    </div>
  );
}
