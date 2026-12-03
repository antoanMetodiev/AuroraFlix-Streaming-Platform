"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Activity, AlertTriangle, Bot, Clock, ExternalLink, Eye, Gauge, Globe, MonitorSmartphone, MousePointerClick, Play, Search, Sparkles, Tv, Users } from "lucide-react";
import { Loader } from "@/components/ui/loader";
import { AdminNav, ago, dateTime, titleHref } from "@/components/admin/admin-shared";
import { BarList, Delta, Funnel, HourColumns, StatusValue, TrendChart, fmt, type Status } from "@/components/admin/admin-analytics-charts";
import type { AnalyticsData } from "@/lib/posthog-admin";

const RANGES = [
  { days: 1, label: "24 часа" },
  { days: 7, label: "7 дни" },
  { days: 30, label: "30 дни" },
  { days: 90, label: "90 дни" },
] as const;

const POSTHOG = "https://eu.posthog.com/project/379814";

type State = { status: "loading" } | { status: "forbidden" } | { status: "not-configured" } | { status: "error" } | { status: "ok"; data: AnalyticsData };

function duration(seconds: number) {
  if (!seconds) return "0 с";
  if (seconds < 60) return `${Math.round(seconds)} с`;
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m} мин ${Math.round(seconds % 60)} с`;
  return `${Math.floor(m / 60)} ч ${m % 60} мин`;
}
const pct = (value: number) => `${Math.round(value * 100)}%`;

/**
 * Admin only: /admin/analytics — what visitors do on the site, from PostHog
 * (anonymous, cookieless), in the site's own look. /api/admin/analytics
 * checks the caller and holds the PostHog key.
 */
export function AdminAnalyticsDashboard() {
  const [days, setDays] = useState<number>(7);
  const [state, setState] = useState<State>({ status: "loading" });
  const [refreshing, setRefreshing] = useState(false);
  const [metric, setMetric] = useState<"sessions" | "pageviews" | "plays">("sessions");

  const load = useCallback(async (range: number, fresh = false) => {
    try {
      const response = await fetch(`/api/admin/analytics?days=${range}${fresh ? "&fresh" : ""}`, { cache: "no-store" });
      if (response.status === 403) return setState({ status: "forbidden" });
      if (response.status === 503) return setState({ status: "not-configured" });
      if (!response.ok) return setState({ status: "error" });
      setState({ status: "ok", data: (await response.json()) as AnalyticsData });
    } catch {
      setState({ status: "error" });
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on range change
    void load(days);
  }, [days, load]);

  // The "now on the site" number, kept fresh while the page is open.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load(days);
    }, 120_000);
    return () => clearInterval(timer);
  }, [days, load]);

  const refresh = async () => {
    setRefreshing(true);
    await load(days, true);
    setRefreshing(false);
  };

  return (
    <div className="mx-auto max-w-[100rem] px-4 pt-6 pb-16 sm:px-6">
      <AdminNav />
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">Аналитика</h1>
          <p className="mt-1 text-sm text-foreground/55">Какво правят посетителите на сайта — анонимно, без бисквитки (PostHog). Твоите посещения не се броят.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-full border border-white/10 bg-white/[0.04] p-1">
            {RANGES.map((range) => (
              <button
                key={range.days}
                type="button"
                onClick={() => {
                  setDays(range.days);
                  setState({ status: "loading" });
                }}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${days === range.days ? "bg-white text-neutral-900" : "text-foreground/65 hover:text-foreground"}`}
              >
                {range.label}
              </button>
            ))}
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
          <a href={POSTHOG} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-2 text-xs text-foreground/60 hover:text-foreground">
            PostHog <ExternalLink size={12} />
          </a>
        </div>
      </div>

      {state.status === "loading" && <Loader className="min-h-[50vh]" />}
      {state.status === "forbidden" && <p className="px-4 py-24 text-center text-foreground/55">Тази страница не е достъпна.</p>}
      {state.status === "not-configured" && (
        <div className="mx-auto mt-16 max-w-xl rounded-2xl border border-amber-300/25 bg-amber-500/10 p-6 text-sm text-amber-100">
          <p className="font-semibold">PostHog ключът липсва или е невалиден.</p>
          <p className="mt-2 text-amber-100/80">
            Създай Personal API key в PostHog (Settings → Personal API keys, scope <code>query:read</code>, проект AuroraFlix) и го сложи като secret на Worker-а: <code>npx wrangler secret put POSTHOG_PERSONAL_API_KEY</code>.
          </p>
        </div>
      )}
      {state.status === "error" && <p className="px-4 py-24 text-center text-foreground/55">PostHog не отговори. Опитай пак след малко.</p>}
      {state.status === "ok" && <Dashboard data={state.data} metric={metric} setMetric={setMetric} />}
    </div>
  );
}

function Card({ title, icon: Icon, hint, children, className = "", action }: { title: string; icon?: typeof Eye; hint?: string; children: React.ReactNode; className?: string; action?: React.ReactNode }) {
  return (
    <section className={`min-w-0 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5 ${className}`}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
            {Icon && <Icon size={16} className="shrink-0 text-violet-300" />}
            {title}
          </h2>
          {hint && <p className="mt-0.5 text-xs text-foreground/50">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Kpi({ label, value, hint, now, before, accent }: { label: string; value: string; hint?: string; now?: number; before?: number; accent?: boolean }) {
  return (
    <div className={`rounded-2xl border p-4 ${accent ? "border-violet-300/30 bg-violet-500/10" : "border-white/10 bg-white/[0.03]"}`}>
      <p className="text-xs font-medium tracking-wide text-foreground/50 uppercase">{label}</p>
      <div className="mt-1 flex items-baseline gap-2">
        <p className="font-display text-2xl font-semibold text-foreground tabular-nums">{value}</p>
        {now != null && before != null && <Delta now={now} before={before} />}
      </div>
      {hint && <p className="mt-0.5 text-xs text-foreground/50">{hint}</p>}
    </div>
  );
}

const vital = (value: number | null, good: number, poor: number): Status => (value == null ? null : value <= good ? "good" : value <= poor ? "ok" : "bad");

function Dashboard({ data, metric, setMetric }: { data: AnalyticsData; metric: "sessions" | "pageviews" | "plays"; setMetric: (m: "sessions" | "pageviews" | "plays") => void }) {
  const t = data.totals;
  const prev = data.previous;
  const period = data.days === 1 ? "предходните 24 ч" : `предходните ${data.days} дни`;
  const metricLabel = { sessions: "Сесии", pageviews: "Прегледи", plays: "Пускания" }[metric];
  const titlePlays = data.titles.map((title) => ({
    name: `${title.title}`,
    value: title.plays,
    hint: `${title.kind === "tv" ? "Сериал" : "Филм"} · ${title.watched10} до 10+ мин · ${title.watched30} до 30+ мин${title.bgAudio ? ` · ${title.bgAudio} с БГ аудио` : ""}`,
    href: titleHref(title.kind, title.tmdbId, title.title) ?? undefined,
  }));

  return (
    <div className="mt-6 space-y-6">
      {/* Live strip */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border border-emerald-300/20 bg-emerald-500/[0.07] px-4 py-3 text-sm">
        <span className="flex items-center gap-2 font-semibold text-emerald-200">
          <span className="relative flex h-2.5 w-2.5">
            {data.live.now > 0 && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />}
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
          </span>
          {fmt(data.live.now)} на сайта сега
        </span>
        <span className="text-foreground/60">{fmt(data.live.lastHour)} сесии през последния час</span>
        <span className="ml-auto text-xs text-foreground/40">данни от {ago(data.generatedAt)}</span>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Посещения" value={fmt(t.sessions)} now={t.sessions} before={prev.sessions} hint={`≈ ${fmt(t.visitors)} посетители · спрямо ${period}`} accent />
        <Kpi label="Отворени страници" value={fmt(t.pageviews)} now={t.pageviews} before={prev.pageviews} hint={`${t.pagesPerSession.toFixed(1)} на посещение`} />
        <Kpi label="Пуснати" value={fmt(t.plays)} now={t.plays} before={prev.plays} hint={`${pct(t.playRate)} от посещенията пускат нещо`} />
        <Kpi label="Гледали 10+ мин" value={fmt(t.watched10)} now={t.watched10} before={prev.watched10} hint={t.plays ? `${pct(t.watched10 / t.plays)} от пусканията` : undefined} />
        <Kpi label="Време на сайта" value={duration(t.medianDuration)} hint={`медиана · средно ${duration(t.avgDuration)}`} />
        <Kpi label="Излизат веднага" value={pct(t.bounceRate)} hint="1 страница и нищо пуснато" />
      </div>

      {/* Trend + hours */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card
          title={`${metricLabel} ${data.days === 1 ? "по часове" : "по дни"}`}
          icon={Activity}
          action={
            <div className="flex rounded-full border border-white/10 bg-white/[0.04] p-0.5">
              {(["sessions", "pageviews", "plays"] as const).map((m) => (
                <button key={m} type="button" onClick={() => setMetric(m)} className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${metric === m ? "bg-white text-neutral-900" : "text-foreground/60 hover:text-foreground"}`}>
                  {{ sessions: "Сесии", pageviews: "Прегледи", plays: "Пускания" }[m]}
                </button>
              ))}
            </div>
          }
        >
          <TrendChart metricLabel={metricLabel} points={data.series.map((point) => ({ label: point.label, value: point[metric], hint: `${fmt(point.sessions)} сесии · ${fmt(point.pageviews)} прегледа · ${fmt(point.plays)} пускания` }))} />
        </Card>
        <Card title="По кое време идват" icon={Clock} hint="Начало на посещението, българско време">
          <HourColumns hours={data.hours} />
        </Card>
      </div>

      {/* Funnel + titles */}
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="От посещение до гледане" icon={Sparkles} hint="Колко посещения стигат до всяка стъпка. „Гледал“ = плейърът е отворен и табът е видим.">
          <Funnel
            steps={[
              { name: "Посещения", value: data.funnel.sessions },
              { name: "Отворили филм или сериал", value: data.funnel.titlePage },
              { name: "Натиснали Play", value: data.funnel.play },
              { name: "Гледали 10+ мин", value: data.funnel.watched10 },
              { name: "Гледали 30+ мин", value: data.funnel.watched30 },
            ]}
          />
        </Card>
        <Card title="Най-гледани заглавия" icon={Tv} hint="Пускания · задръж мишката за подробности">
          <BarList items={titlePlays} limit={10} empty="Още никой не е пуснал нищо." />
        </Card>
      </div>

      {/* Players */}
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Плейъри" icon={Play} hint="Колко пъти е пуснат всеки и колко често хората остават 10+ мин">
          {data.players.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-foreground/45">
                    <th className="pb-2 font-medium">Плейър</th>
                    <th className="pb-2 text-right font-medium">Пускания</th>
                    <th className="pb-2 text-right font-medium">10+ мин</th>
                    <th className="pb-2 text-right font-medium">30+ мин</th>
                    <th className="w-1/3 pb-2 pl-4 font-medium">Остават 10+ мин</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {data.players.map((player) => {
                    const rate = player.plays ? player.watched10 / player.plays : 0;
                    return (
                      <tr key={player.id}>
                        <td className="py-2 text-foreground/90">
                          {player.name}
                          {player.bgAudio > 0 && <span className="ml-2 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-foreground/60">БГ аудио {player.bgAudio}</span>}
                        </td>
                        <td className="py-2 text-right tabular-nums">{fmt(player.plays)}</td>
                        <td className="py-2 text-right tabular-nums">{fmt(player.watched10)}</td>
                        <td className="py-2 text-right tabular-nums">{fmt(player.watched30)}</td>
                        <td className="py-2 pl-4">
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                              <div className="h-full rounded-full bg-violet-400/70" style={{ width: `${Math.min(100, rate * 100)}%` }} />
                            </div>
                            <span className="w-9 text-right text-xs tabular-nums text-foreground/70">{pct(rate)}</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-foreground/45">Няма пускания още.</p>
          )}
        </Card>
        <Card title="Смени на плейър" icon={MousePointerClick} hint="Много смени ОТ даден плейър = при хората той не тръгва">
          <BarList
            items={data.switches.map((s) => ({ name: `${s.from}  →  ${s.to}`, value: s.count, hint: s.auto ? `${s.auto} от тях автоматично` : undefined }))}
            empty="Никой не е сменял плейър."
          />
        </Card>
      </div>

      {/* Search */}
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Какво търсят" icon={Search} hint="Задръж мишката: колко от тези посещения после пускат нещо">
          <BarList items={data.searches.top.map((s) => ({ name: `${s.query}`, value: s.count, hint: `${s.type} · ${s.withPlay} от ${s.count} последвани от Play` }))} empty="Няма търсения." />
        </Card>
        <Card title="Търсят, но не пускат нищо" icon={AlertTriangle} hint="Най-вероятно го нямаме — кандидати за каталога">
          {data.searches.missing.length ? (
            <ul className="divide-y divide-white/5">
              {data.searches.missing.slice(0, 15).map((s) => (
                <li key={s.query} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 truncate text-foreground/90">„{s.query}“</span>
                  <span className="shrink-0 text-xs text-foreground/50 tabular-nums">
                    {s.count}× · {ago(s.last)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-foreground/45">Всички търсения завършват с Play 🎉</p>
          )}
        </Card>
      </div>

      {/* Audience */}
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        <Card title="Откъде идват" icon={Globe}>
          <BarList items={data.sources} total={t.sessions} />
        </Card>
        <Card title="Първа страница" icon={Eye} hint="Къде влизат">
          <BarList items={data.landing} total={t.sessions} />
        </Card>
        <Card title="Устройства" icon={MonitorSmartphone}>
          <BarList items={data.devices} total={t.sessions} />
          <div className="mt-4 border-t border-white/5 pt-3">
            <p className="mb-2 text-xs text-foreground/45">Браузъри</p>
            <BarList items={data.browsers} total={t.sessions} limit={5} />
          </div>
        </Card>
        <Card title="Държави" icon={Users}>
          <BarList items={data.countries.filter((c) => c.name !== "Неизвестно")} total={t.sessions} empty="PostHog не пази държавата: в настройките е включено „Discard client IP data“." />
          <div className="mt-4 border-t border-white/5 pt-3">
            <p className="mb-2 text-xs text-foreground/45">Операционни системи</p>
            <BarList items={data.os} total={t.sessions} limit={5} />
          </div>
        </Card>
      </div>

      {/* Pages */}
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Видове страници" icon={Eye} hint="Прегледи · колко надолу скролват · колко време стоят">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-foreground/45">
                  <th className="pb-2 font-medium">Страница</th>
                  <th className="pb-2 text-right font-medium">Прегледи</th>
                  <th className="pb-2 text-right font-medium">Скрол</th>
                  <th className="pb-2 text-right font-medium">Време</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {data.pages.map((page) => (
                  <tr key={page.name}>
                    <td className="py-2 text-foreground/90">{page.name}</td>
                    <td className="py-2 text-right tabular-nums">{fmt(page.views)}</td>
                    <td className="py-2 text-right tabular-nums text-foreground/70">{page.scroll == null ? "—" : pct(page.scroll)}</td>
                    <td className="py-2 text-right tabular-nums text-foreground/70">{page.seconds == null ? "—" : duration(page.seconds)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="Най-отваряни страници" icon={Eye}>
          <BarList items={data.topPages.map((page) => ({ name: page.name, value: page.views, href: page.path, hint: page.scroll == null ? undefined : `скрол ${pct(page.scroll)}` }))} limit={10} />
        </Card>
      </div>

      {/* Problems */}
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Скорост на сайта при хората" icon={Gauge} hint="75-и персентил · добре: LCP ≤ 2,5 s, INP ≤ 200 ms, CLS ≤ 0,1">
          {data.vitals.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-foreground/45">
                    <th className="pb-2 font-medium">Страница</th>
                    <th className="pb-2 font-medium" title="Largest Contentful Paint — кога се вижда основното съдържание">
                      Зареждане (LCP)
                    </th>
                    <th className="pb-2 font-medium" title="Interaction to Next Paint — колко бързо реагира на клик">
                      Реакция (INP)
                    </th>
                    <th className="pb-2 font-medium" title="Cumulative Layout Shift — колко подскача съдържанието">
                      Подскачане (CLS)
                    </th>
                    <th className="pb-2 text-right font-medium">Мерения</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {data.vitals.map((v) => (
                    <tr key={v.page}>
                      <td className="py-2 pr-3 text-foreground/90">{v.page}</td>
                      <td className="py-2 pr-3">
                        <StatusValue value={v.lcp == null ? "" : (v.lcp / 1000).toFixed(1)} unit=" s" status={vital(v.lcp, 2500, 4000)} />
                      </td>
                      <td className="py-2 pr-3">
                        <StatusValue value={v.inp == null ? "" : fmt(v.inp)} unit=" ms" status={vital(v.inp, 200, 500)} />
                      </td>
                      <td className="py-2 pr-3">
                        <StatusValue value={v.cls == null ? "" : v.cls.toFixed(2)} status={vital(v.cls, 0.1, 0.25)} />
                      </td>
                      <td className="py-2 text-right text-foreground/60 tabular-nums">{fmt(v.samples)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-foreground/45">Няма мерения още.</p>
          )}
        </Card>
        <Card title="Кликове без резултат" icon={AlertTriangle} hint="Ядосани кликове (много бързо на едно място) и кликове, след които нищо не става">
          {data.frustration.length ? (
            <ul className="divide-y divide-white/5">
              {data.frustration.slice(0, 15).map((f, i) => (
                <li key={i} className="flex items-start justify-between gap-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="truncate text-foreground/90">
                      <span className={f.kind === "Ядосан клик" ? "text-rose-300" : "text-amber-300"}>{f.kind}</span>
                      {f.element && <span className="text-foreground/70"> върху „{f.element.slice(0, 60)}“</span>}
                    </p>
                    <a href={f.path} className="block truncate text-xs text-foreground/45 hover:underline">
                      {f.page}
                    </a>
                  </div>
                  <span className="shrink-0 text-xs text-foreground/50 tabular-nums">
                    {f.count}× · {ago(f.last)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-foreground/45">Няма проблемни кликове 👌</p>
          )}
        </Card>
      </div>

      {/* Actions */}
      <div className="grid gap-6 xl:grid-cols-3">
        <Card title="Въпроси към AI асистента" icon={Bot}>
          {data.assistant.length ? (
            <ul className="max-h-96 divide-y divide-white/5 overflow-y-auto pr-1">
              {data.assistant.map((a, i) => (
                <li key={i} className="py-2 text-sm">
                  <p className="text-foreground/90">„{a.message}“</p>
                  <p className="mt-0.5 text-xs text-foreground/45">{ago(a.at)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-foreground/45">Никой не е питал асистента.</p>
          )}
        </Card>
        <Card title="Поръчки" icon={Sparkles} hint="„Поръчай“ заглавие и „Добави субтитри“">
          {data.requests.length ? (
            <ul className="max-h-96 divide-y divide-white/5 overflow-y-auto pr-1">
              {data.requests.map((r, i) => (
                <li key={i} className="flex items-start justify-between gap-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="text-foreground/90">
                      {r.what}
                      {r.ok === false && <span className="ml-2 text-xs text-rose-300">неуспешно</span>}
                    </p>
                    <p className="truncate text-xs text-foreground/45">{r.page}</p>
                  </div>
                  <span className="shrink-0 text-xs text-foreground/45">{ago(r.at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-foreground/45">Няма поръчки.</p>
          )}
        </Card>
        <Card title="Филтри в каталога" icon={MousePointerClick}>
          <BarList items={data.filters} empty="Никой не е филтрирал." />
          {data.otherActions.length > 0 && (
            <div className="mt-4 border-t border-white/5 pt-3">
              <p className="mb-2 text-xs text-foreground/45">Други действия</p>
              <BarList items={data.otherActions} />
            </div>
          )}
        </Card>
      </div>

      {/* Sessions + feed */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card title="Последни посещения" icon={Users} hint={`Всяко посещение поотделно (анонимно)${data.replays ? ` · ${data.replays} със запис` : ""}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-foreground/45">
                  <th className="pb-2 font-medium">Кога</th>
                  <th className="pb-2 font-medium">Откъде · устройство</th>
                  <th className="pb-2 font-medium">Влезе в</th>
                  <th className="pb-2 text-right font-medium">Стр.</th>
                  <th className="pb-2 pl-3 font-medium">Пусна</th>
                  <th className="pb-2 text-right font-medium">Време</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {data.sessions.map((s) => (
                  <tr key={s.id} className="align-top">
                    <td className="py-2 pr-3 whitespace-nowrap text-foreground/70" title={dateTime(s.start)}>
                      {ago(s.start)}
                    </td>
                    <td className="py-2 pr-3 text-foreground/80">
                      {s.source}
                      <span className="block text-xs text-foreground/45">
                        {[s.device, s.browser, s.os].filter(Boolean).join(" · ")}
                        {s.country && ` · ${s.country}`}
                      </span>
                    </td>
                    <td className="max-w-48 truncate py-2 pr-3 text-foreground/80">{s.entry}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{s.pages}</td>
                    <td className="max-w-48 py-2 pr-3 pl-3 text-foreground/80">
                      {s.firstPlay ? (
                        <span className="block truncate">
                          ▶ {s.firstPlay}
                          {s.plays > 1 && <span className="text-xs text-foreground/45"> +{s.plays - 1}</span>}
                        </span>
                      ) : (
                        <span className="text-foreground/35">—</span>
                      )}
                      {s.watched10 > 0 && <span className="text-xs text-emerald-300">гледа 10+ мин</span>}
                    </td>
                    <td className="py-2 text-right whitespace-nowrap tabular-nums text-foreground/70">
                      {duration(s.seconds)}
                      {s.replay && (
                        <a href={`${POSTHOG}/replay/${s.id}`} target="_blank" rel="noreferrer" className="ml-2 text-xs text-violet-300 hover:underline">
                          запис
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.sessions.length && <p className="py-6 text-center text-sm text-foreground/45">Няма посещения в този период.</p>}
          </div>
        </Card>
        <Card title="На живо" icon={Activity} hint="Последните действия на сайта (2 дни)">
          <ul className="max-h-[40rem] space-y-0.5 overflow-y-auto pr-1">
            {data.feed.map((event, i) => (
              <li key={i} className="flex items-start gap-2.5 rounded-lg px-1.5 py-1.5 text-sm hover:bg-white/[0.03]">
                <span
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                    event.kind === "play" ? "bg-violet-400" : event.kind === "search" ? "bg-sky-400" : event.kind === "problem" ? "bg-rose-400" : event.kind === "action" ? "bg-amber-300" : "bg-white/25"
                  }`}
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <p className="leading-snug text-foreground/85">
                    <span className="text-foreground/45">Посетител #{event.sid.slice(-4)}</span> {event.text}
                  </p>
                  <p className="text-xs text-foreground/40">
                    {ago(event.at)}
                    {event.device && ` · ${event.device}`}
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-foreground/40">
            ● лилаво — гледане · ● синьо — търсене · ● жълто — действие · ● червено — проблем. Пълни записи:{" "}
            <Link href={`${POSTHOG}/replay/home`} target="_blank" className="text-violet-300 hover:underline">
              PostHog → Replay
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
}
