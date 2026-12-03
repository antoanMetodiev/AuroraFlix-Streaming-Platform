"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { Loader } from "@/components/ui/loader";
import { AdminNav, ago, dateTime, titleHref } from "@/components/admin/admin-shared";
import { BarList, Funnel, HourColumns, StatusValue, TrendChart, fmt, type Status } from "@/components/admin/admin-analytics-charts";
import { BigStat, PageIntro, Panel, Section, Summary, byDay, compare, plural, type Tone } from "@/components/admin/admin-ui";
import type { AnalyticsData } from "@/lib/posthog-admin";

const RANGES = [
  { days: 1, label: "Днес (24 ч)" },
  { days: 7, label: "7 дни" },
  { days: 30, label: "30 дни" },
  { days: 90, label: "90 дни" },
] as const;

const POSTHOG = "https://eu.posthog.com/project/379814";

type State = { status: "loading" } | { status: "forbidden" } | { status: "not-configured" } | { status: "error" } | { status: "ok"; data: AnalyticsData };
type Metric = "sessions" | "pageviews" | "plays";

function duration(seconds: number) {
  if (!seconds) return "0 секунди";
  if (seconds < 60) return `${Math.round(seconds)} секунди`;
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m} мин ${Math.round(seconds % 60)} сек`;
  return `${Math.floor(m / 60)} ч ${m % 60} мин`;
}
const pct = (value: number) => `${Math.round(value * 100)}%`;

/**
 * Admin only: /admin/analytics — what visitors do on the site, from PostHog
 * (anonymous, cookieless), written so that anyone can read it: a summary in
 * plain sentences, then numbered sections, each chart with a "what this
 * means" line. /api/admin/analytics checks the caller and holds the key.
 */
export function AdminAnalyticsDashboard() {
  const [days, setDays] = useState<number>(7);
  const [state, setState] = useState<State>({ status: "loading" });
  const [refreshing, setRefreshing] = useState(false);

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

  // Keeps "on the site now" fresh while the tab is open.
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
      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <PageIntro
          emoji="📊"
          title="Аналитика"
          lead="Какво правят хората на сайта: колко идват, какво гледат, какво търсят и къде срещат проблеми. Всичко е анонимно — не знаем кой е кой. Твоите собствени посещения не се броят."
          help={
            <>
              <p>
                <b>Посещение</b> = един човек отваря сайта и разглежда (докато не го затвори). Ако същият човек дойде утре пак, това е второ посещение.
              </p>
              <p>
                <b>Пуснал</b> = натиснал Play на филм или епизод. <b>Гледал 10+ мин</b> = плейърът е стоял отворен и видим поне 10 минути.
              </p>
              <p>
                Горе вдясно избираш за какъв период да са числата. Под всяка графика има 💡 с обяснение. Задръж мишката върху лента, за да видиш подробности.
              </p>
              <p>✅ = добре · 👀 = виж го · ⚠️ = проблем.</p>
            </>
          }
        />
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-full border border-white/10 bg-white/[0.04] p-1" role="group" aria-label="Период">
            {RANGES.map((range) => (
              <button
                key={range.days}
                type="button"
                onClick={() => {
                  setDays(range.days);
                  setState({ status: "loading" });
                }}
                className={`rounded-full px-3.5 py-2 text-sm font-semibold transition ${days === range.days ? "bg-white text-neutral-900" : "text-foreground/65 hover:text-foreground"}`}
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
              className="rounded-full border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-medium text-foreground/80 transition hover:bg-white/10 disabled:opacity-50"
            >
              {refreshing ? "⏳ Обновява се…" : "🔄 Обнови"}
            </button>
          )}
        </div>
      </div>

      {state.status === "loading" && <Loader className="min-h-[50vh]" />}
      {state.status === "forbidden" && <p className="px-4 py-24 text-center text-foreground/55">Тази страница не е достъпна.</p>}
      {state.status === "not-configured" && (
        <div className="mx-auto mt-16 max-w-xl rounded-2xl border border-amber-300/25 bg-amber-500/10 p-6 text-sm text-amber-100">
          <p className="font-semibold">⚠️ Липсва ключът за PostHog.</p>
          <p className="mt-2 text-amber-100/80">
            Създай Personal API key в PostHog (Settings → Personal API keys, Query: Read, проект AuroraFlix) и го сложи на сайта: <code>npx wrangler secret put POSTHOG_PERSONAL_API_KEY</code>.
          </p>
        </div>
      )}
      {state.status === "error" && <p className="px-4 py-24 text-center text-foreground/55">😕 PostHog не отговори. Опитай пак след малко с „Обнови“.</p>}
      {state.status === "ok" && <Dashboard data={state.data} />}
    </div>
  );
}

const PERIOD_WORDS: Record<number, { now: string; before: string }> = {
  1: { now: "последните 24 часа", before: "предишните 24 часа" },
  7: { now: "последните 7 дни", before: "предишните 7 дни" },
  30: { now: "последните 30 дни", before: "предишните 30 дни" },
  90: { now: "последните 90 дни", before: "предишните 90 дни" },
};

const vital = (value: number | null, good: number, poor: number): Status => (value == null ? null : value <= good ? "good" : value <= poor ? "ok" : "bad");

/** The page's story in plain sentences, from the data. */
function buildSummary(d: AnalyticsData) {
  const t = d.totals;
  const words = PERIOD_WORDS[d.days] ?? PERIOD_WORDS[7];
  const items: { tone: Tone; text: React.ReactNode }[] = [];

  if (!t.sessions) {
    items.push({ tone: "info", text: `За ${words.now} още няма посещения.` });
    return items;
  }

  const change = compare(t.sessions, d.previous.sessions, words.before);
  items.push({
    tone: change?.tone === "bad" ? "warn" : "good",
    text: (
      <>
        За {words.now} сайтът е посетен <b>{plural(t.sessions, "път", "пъти")}</b> от около <b>{plural(t.visitors, "човек", "души")}</b>.
        {change && d.previous.sessions > 0 && <> Това е {change.text.replace(/^[▲▼➖]\s*/, "")}.</>}
      </>
    ),
  });

  items.push({
    tone: t.playRate >= 0.4 ? "good" : "warn",
    text: (
      <>
        <b>{pct(t.playRate)}</b> от посещенията пускат нещо да гледат{t.playRate >= 0.4 ? " — много добре." : " — повечето само разглеждат."}
      </>
    ),
  });

  if (t.plays) {
    const kept = t.watched10 / t.plays;
    items.push({
      tone: kept >= 0.35 ? "good" : "warn",
      text: (
        <>
          От всички пускания <b>{pct(kept)}</b> стигат до 10 минути гледане{kept < 0.35 ? " — много хора спират рано (може плейърът да не им тръгва)." : "."}
        </>
      ),
    });
  }

  if (d.titles[0]?.plays) {
    items.push({
      tone: "info",
      text: (
        <>
          Най-гледано: <b>„{d.titles[0].title}“</b> ({plural(d.titles[0].plays, "пускане", "пускания")}).
          {d.titles[1]?.plays ? <> След него — „{d.titles[1].title}“.</> : null}
        </>
      ),
    });
  }

  const best = [...d.players].filter((p) => p.plays >= 3).sort((a, b) => b.watched10 / b.plays - a.watched10 / a.plays)[0];
  if (best) items.push({ tone: "good", text: <>Най-добрият плейър е <b>{best.name}</b> — при него {pct(best.watched10 / best.plays)} от хората гледат над 10 минути.</> });

  const fromCount = new Map<string, number>();
  for (const s of d.switches) fromCount.set(s.from, (fromCount.get(s.from) ?? 0) + s.count);
  const worst = [...fromCount.entries()].sort((a, b) => b[1] - a[1])[0];
  if (worst && worst[1] >= 3) items.push({ tone: "warn", text: <>Хората най-често сменят <b>от {worst[0]}</b> към друг плейър ({plural(worst[1], "път", "пъти")}) — вероятно понякога не им тръгва.</> });

  if (d.searches.missing.length) {
    const examples = d.searches.missing.slice(0, 3).map((s) => `„${s.query}“`).join(", ");
    items.push({ tone: "warn", text: <>Има <b>{plural(d.searches.missing.length, "търсене", "търсения")}</b>, след които никой не пусна нищо — например {examples}. Може би ги нямаме в каталога.</> });
  }

  const realSources = d.sources.filter((s) => s.name !== "Директно" && s.name !== "Вътрешен");
  if (realSources[0]) items.push({ tone: "info", text: <>Отвън хората идват най-много от <b>{realSources[0].name}</b> ({plural(realSources[0].value, "посещение", "посещения")}).</> });

  const phone = d.devices.find((x) => x.name === "Телефон")?.value ?? 0;
  if (t.sessions >= 5) items.push({ tone: "info", text: <>{pct(phone / t.sessions)} от посещенията са от <b>телефон</b>, останалите — от компютър или таблет.</> });

  const jumpy = d.vitals.filter((v) => vital(v.cls, 0.1, 0.25) === "bad" && v.samples >= 3).map((v) => v.page);
  if (jumpy.length) items.push({ tone: "bad", text: <>Съдържанието <b>подскача при зареждане</b> на: {jumpy.join(", ")}. Това дразни хората и сваля сайта в Google.</> });
  const slow = d.vitals.filter((v) => vital(v.lcp, 2500, 4000) === "bad" && v.samples >= 3).map((v) => v.page);
  if (slow.length) items.push({ tone: "bad", text: <>Бавно зареждане (над 4 секунди) на: {slow.join(", ")}.</> });

  const rage = d.frustration.reduce((a, f) => a + f.count, 0);
  if (rage) items.push({ tone: "warn", text: <>{plural(rage, "път", "пъти")} някой е кликнал и <b>нищо не е станало</b> — виж раздел 7.</> });

  const peak = d.hours.indexOf(Math.max(...d.hours));
  items.push({ tone: "info", text: <>Най-много хора идват между <b>{String(peak).padStart(2, "0")}:00 и {String((peak + 1) % 24).padStart(2, "0")}:00</b> часа.</> });

  return items;
}

function Dashboard({ data }: { data: AnalyticsData }) {
  const [metric, setMetric] = useState<Metric>("sessions");
  const t = data.totals;
  const words = PERIOD_WORDS[data.days] ?? PERIOD_WORDS[7];
  const metricLabel = { sessions: "Посещения", pageviews: "Отворени страници", plays: "Пуснати" }[metric];

  return (
    <div className="mt-6 space-y-10">
      <LiveNow data={data} />
      <Summary items={buildSummary(data)} />

      {/* 1 */}
      <Section n={1} emoji="👥" title="Колко хора идват" lead={`Числата са за ${words.now}. Под всяко число пише дали е повече или по-малко от ${words.before}.`}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <BigStat emoji="🚪" label="Посещения" value={fmt(t.sessions)} change={compare(t.sessions, data.previous.sessions, words.before)} explain={`Толкова пъти някой е отворил сайта. Около ${fmt(t.visitors)} различни души.`} accent />
          <BigStat emoji="▶️" label="Пуснаха нещо" value={fmt(t.plays)} change={compare(t.plays, data.previous.plays, words.before)} explain={`Толкова пъти е натиснат Play. ${pct(t.playRate)} от посещенията пускат поне едно нещо.`} />
          <BigStat emoji="🍿" label="Гледаха над 10 минути" value={fmt(t.watched10)} change={compare(t.watched10, data.previous.watched10, words.before)} explain="Толкова пъти някой е останал да гледа поне 10 минути — значи плейърът е тръгнал и му е харесало." />
          <BigStat emoji="⏱️" label="Колко време стоят" value={duration(t.medianDuration)} explain={`Половината посещения са по-кратки от това, половината — по-дълги. Средно: ${duration(t.avgDuration)}. ${pct(t.bounceRate)} си тръгват веднага, без да пуснат нищо.`} />
        </div>
        <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Panel
            emoji="📈"
            title={`${metricLabel} ${data.days === 1 ? "по часове" : "по дни"}`}
            explain="Колкото по-високо е линията, толкова повече. Задръж мишката върху графиката, за да видиш точното число за всеки ден."
            action={
              <div className="flex rounded-full border border-white/10 bg-white/[0.04] p-0.5">
                {(["sessions", "pageviews", "plays"] as const).map((m) => (
                  <button key={m} type="button" onClick={() => setMetric(m)} className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${metric === m ? "bg-white text-neutral-900" : "text-foreground/60 hover:text-foreground"}`}>
                    {{ sessions: "Посещения", pageviews: "Страници", plays: "Пуснати" }[m]}
                  </button>
                ))}
              </div>
            }
          >
            <TrendChart metricLabel={metricLabel} points={data.series.map((p) => ({ label: p.label, value: p[metric], hint: `${fmt(p.sessions)} посещения · ${fmt(p.pageviews)} страници · ${fmt(p.plays)} пуснати` }))} />
          </Panel>
          <Panel emoji="🕐" title="По кое време на деня идват" explain="Всяка колонка е един час (българско време). По-висока колонка = повече хора идват в този час.">
            <HourColumns hours={data.hours} />
          </Panel>
        </div>
      </Section>

      {/* 2 */}
      <Section n={2} emoji="🎬" title="Какво гледат">
        <div className="grid gap-6 xl:grid-cols-2">
          <Panel emoji="🪜" title="От влизане до гледане" explain="Всяко стъпало показва колко посещения са стигнали дотам. Където лентата рязко намалява — там губим хората.">
            <Funnel
              steps={[
                { name: "Влязоха в сайта", value: data.funnel.sessions },
                { name: "Отвориха филм или сериал", value: data.funnel.titlePage },
                { name: "Натиснаха Play", value: data.funnel.play },
                { name: "Гледаха над 10 минути", value: data.funnel.watched10 },
                { name: "Гледаха над 30 минути", value: data.funnel.watched30 },
              ]}
            />
          </Panel>
          <Panel emoji="🏆" title="Най-гледани заглавия" explain="Колко пъти е пуснато всяко заглавие. Натисни името, за да отвориш страницата му. Задръж мишката — колко са гледали над 10 и 30 минути.">
            <BarList
              limit={10}
              empty="Още никой не е пуснал нищо."
              items={data.titles.map((title) => ({
                name: `${title.kind === "tv" ? "📺" : "🎞️"} ${title.title}`,
                value: title.plays,
                hint: `${title.kind === "tv" ? "Сериал" : "Филм"} · ${title.watched10} гледали 10+ мин · ${title.watched30} гледали 30+ мин${title.bgAudio ? ` · ${title.bgAudio} с БГ аудио` : ""}`,
                href: titleHref(title.kind, title.tmdbId, title.title) ?? undefined,
              }))}
            />
          </Panel>
        </div>
        <div className="grid gap-6 xl:grid-cols-2">
          <Panel emoji="⏳" title="Колко дълго гледат" explain="Всяко посещение е сложено в една от групите. Например „Пуснаха, но под 10 минути“ = натиснали Play, но са спрели бързо.">
            <BarList items={data.watchTime} total={t.sessions} limit={5} />
          </Panel>
          <Panel emoji="🎭" title="Филми или сериали" explain="Какво пускат повече. „С БГ аудио“ = пуснали версия с български дублаж.">
            {data.mix.plays ? (
              <BarList
                total={data.mix.plays}
                items={[
                  { name: "🎞️ Филми", value: data.mix.movies },
                  { name: "📺 Сериали", value: data.mix.series },
                  { name: "🇧🇬 С БГ аудио (от всички)", value: data.mix.bgAudio },
                ]}
              />
            ) : (
              <p className="py-6 text-center text-sm text-foreground/45">Няма пускания още.</p>
            )}
          </Panel>
        </div>
      </Section>

      {/* 3 */}
      <Section n={3} emoji="▶️" title="Плейъри" lead="Кой плейър работи добре и кой не.">
        <div className="grid gap-6 xl:grid-cols-2">
          <Panel emoji="📺" title="Кой плейър колко добре работи" explain="Колкото по-дълга е зелената лента, толкова повече хора остават да гледат с този плейър. Ако е къса — плейърът често не тръгва или е лош.">
            {data.players.length ? (
              <ul className="space-y-4">
                {data.players.map((player) => {
                  const rate = player.plays ? player.watched10 / player.plays : 0;
                  const tone = player.plays < 3 ? "text-foreground/50" : rate >= 0.3 ? "text-emerald-300" : rate >= 0.1 ? "text-amber-300" : "text-rose-300";
                  const word = player.plays < 3 ? "малко данни" : rate >= 0.3 ? "✅ добре" : rate >= 0.1 ? "👀 средно" : "⚠️ слабо";
                  return (
                    <li key={player.id}>
                      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                        <span className="font-semibold text-foreground">
                          {player.name} <span className={`ml-1 text-xs font-medium ${tone}`}>{word}</span>
                        </span>
                        <span className="text-foreground/65 tabular-nums">
                          пуснат {plural(player.plays, "път", "пъти")} · {player.watched10} гледали 10+ мин
                        </span>
                      </div>
                      <div className="h-3 overflow-hidden rounded-full bg-white/[0.07]">
                        <div className={`h-full rounded-full ${rate >= 0.3 ? "bg-emerald-400" : rate >= 0.1 ? "bg-amber-400" : "bg-rose-400"}`} style={{ width: `${Math.max(player.plays ? 2 : 0, rate * 100)}%` }} />
                      </div>
                      <p className="mt-0.5 text-xs text-foreground/50">{pct(rate)} от пусканията стигат до 10 минути</p>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="py-6 text-center text-sm text-foreground/45">Няма пускания още.</p>
            )}
          </Panel>
          <Panel emoji="🔀" title="Смени на плейър" explain="„EmbedMaster → CineSrc“ = човекът е бил на EmbedMaster и е минал на CineSrc. Ако от един плейър често бягат — той има проблем.">
            <BarList items={data.switches.map((s) => ({ name: `${s.from}  →  ${s.to}`, value: s.count, hint: s.auto ? `${s.auto} от тях сменени автоматично от сайта` : undefined }))} empty="Никой не е сменял плейър." />
          </Panel>
        </div>
      </Section>

      {/* 4 */}
      <Section n={4} emoji="🔍" title="Какво търсят">
        <div className="grid gap-6 xl:grid-cols-2">
          <Panel emoji="🔎" title="Най-честите търсения" explain="Какво пишат хората в търсачката. Задръж мишката — колко от тях после са пуснали нещо.">
            <BarList items={data.searches.top.map((s) => ({ name: s.query, value: s.count, hint: `търсено в ${s.type} · ${s.withPlay} от ${s.count} пъти после пуснаха нещо` }))} empty="Никой не е търсил." />
          </Panel>
          <Panel emoji="🤷" title="Търсят, но не пускат нищо" explain="След тези търсения човекът не е пуснал нищо. Най-вероятно нямаме това заглавие — добри идеи за добавяне.">
            {data.searches.missing.length ? (
              <ul className="divide-y divide-white/5">
                {data.searches.missing.slice(0, 15).map((s) => (
                  <li key={s.query} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span className="min-w-0 truncate font-medium text-foreground/90">„{s.query}“</span>
                    <span className="shrink-0 text-xs text-foreground/55 tabular-nums">
                      {plural(s.count, "път", "пъти")} · {ago(s.last)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-center text-sm text-foreground/45">✅ Всички търсения завършват с пускане.</p>
            )}
          </Panel>
        </div>
      </Section>

      {/* 5 */}
      <Section n={5} emoji="🌍" title="Кои са и откъде идват" lead="Процентът до всяко число е част от всички посещения.">
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
          <Panel emoji="🧭" title="Откъде идват" explain="„Директно“ = написали адреса сами или от отметка. Google = от търсене в Google.">
            <BarList items={data.sources} total={t.sessions} />
          </Panel>
          <Panel emoji="📱" title="С какво влизат" explain="Телефон, компютър или таблет.">
            <BarList items={data.devices} total={t.sessions} />
            <p className="mt-4 mb-2 text-xs font-semibold text-foreground/55">Браузър</p>
            <BarList items={data.browsers} total={t.sessions} limit={5} />
          </Panel>
          <Panel emoji="🗣️" title="Какъв език говорят" explain="Езикът, на който е настроен браузърът им.">
            <BarList items={data.languages} total={t.sessions} />
            <p className="mt-4 mb-2 text-xs font-semibold text-foreground/55">Операционна система</p>
            <BarList items={data.os} total={t.sessions} limit={5} />
          </Panel>
          <Panel emoji="🗺️" title="От коя държава" explain="Ако е празно: в PostHog е включено „Discard client IP data“ и държавата не се пази.">
            <BarList items={data.countries.filter((c) => c.name !== "Неизвестно")} total={t.sessions} empty="Няма данни за държави (IP адресите не се пазят)." />
          </Panel>
        </div>
      </Section>

      {/* 6 */}
      <Section n={6} emoji="🧭" title="Как се движат по сайта">
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          <Panel emoji="🚪" title="Къде влизат" explain="Първата страница, която виждат. Обикновено идват директно на филм от Google.">
            <BarList items={data.landing} total={t.sessions} />
          </Panel>
          <Panel emoji="👋" title="Къде си тръгват" explain="Последната страница преди да затворят сайта. Нормално е да е страница на филм (там гледат).">
            <BarList items={data.exits} total={t.sessions} />
          </Panel>
          <Panel emoji="👆" title="Най-натискани бутони" explain="Върху кой текст кликат най-много и на коя страница.">
            <BarList items={data.clicks.map((c) => ({ name: c.text, value: c.count, hint: c.page }))} empty="Няма кликове още." />
          </Panel>
        </div>
        <div className="grid gap-6 xl:grid-cols-2">
          <Panel emoji="📄" title="Видове страници" explain="„Скрол“ = докъде надолу стигат средно (100% = до дъното). „Време“ = колко стоят на страницата средно.">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-foreground/50">
                    <th className="pb-2 font-semibold">Страница</th>
                    <th className="pb-2 text-right font-semibold">Отворена</th>
                    <th className="pb-2 text-right font-semibold">Скрол</th>
                    <th className="pb-2 text-right font-semibold">Време</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {data.pages.map((page) => (
                    <tr key={page.name}>
                      <td className="py-2.5 text-foreground/90">{page.name}</td>
                      <td className="py-2.5 text-right tabular-nums">{plural(page.views, "път", "пъти")}</td>
                      <td className="py-2.5 text-right tabular-nums text-foreground/70">{page.scroll == null ? "—" : pct(page.scroll)}</td>
                      <td className="py-2.5 text-right tabular-nums text-foreground/70">{page.seconds == null ? "—" : duration(page.seconds)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel emoji="⭐" title="Най-отваряни страници" explain="Точните страници, които се отварят най-много. Натисни, за да я отвориш.">
            <BarList limit={10} items={data.topPages.map((page) => ({ name: page.name, value: page.views, href: page.path, hint: page.scroll == null ? undefined : `скролват средно до ${pct(page.scroll)}` }))} />
          </Panel>
        </div>
      </Section>

      {/* 7 */}
      <Section n={7} emoji="🛠️" title="Проблеми" lead="Неща, които дразнят хората и трябва да се оправят.">
        <div className="grid gap-6 xl:grid-cols-2">
          <Panel emoji="⚡" title="Колко бърз е сайтът при хората" explain="Измерено на телефоните и компютрите на посетителите. ✓ зелено = добре, ! жълто = може по-добре, ✕ червено = лошо. Числата са за по-бавните 25% от посещенията.">
            {data.vitals.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-foreground/50">
                      <th className="pb-2 pr-3 font-semibold">Страница</th>
                      <th className="pb-2 pr-3 font-semibold">Показва се за</th>
                      <th className="pb-2 pr-3 font-semibold">Реагира на клик за</th>
                      <th className="pb-2 pr-3 font-semibold">Подскача ли</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {data.vitals.map((v) => (
                      <tr key={v.page}>
                        <td className="py-2.5 pr-3 text-foreground/90">
                          {v.page}
                          <span className="block text-[11px] text-foreground/40">{plural(v.samples, "мерене", "мерения")}</span>
                        </td>
                        <td className="py-2.5 pr-3">
                          <StatusValue value={v.lcp == null ? "" : (v.lcp / 1000).toFixed(1)} unit=" сек" status={vital(v.lcp, 2500, 4000)} />
                        </td>
                        <td className="py-2.5 pr-3">
                          <StatusValue value={v.inp == null ? "" : fmt(v.inp)} unit=" мс" status={vital(v.inp, 200, 500)} />
                        </td>
                        <td className="py-2.5 pr-3">
                          <StatusValue value={v.cls == null ? "" : vital(v.cls, 0.1, 0.25) === "good" ? "не" : vital(v.cls, 0.1, 0.25) === "ok" ? "малко" : "много"} status={vital(v.cls, 0.1, 0.25)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-3 text-xs text-foreground/45">„Показва се за“ — до 2,5 сек е добре. „Реагира на клик“ — до 0,2 сек е добре. „Подскача“ — дали нещата се местят, докато страницата се зарежда.</p>
              </div>
            ) : (
              <p className="py-6 text-center text-sm text-foreground/45">Няма мерения още.</p>
            )}
          </Panel>
          <Panel emoji="😤" title="Кликове, след които нищо не става" explain="„Ядосан клик“ = някой е натиснал много пъти бързо на едно място (нещо не реагира). „Клик без ефект“ = натиснал е, но нищо не се е случило.">
            {data.frustration.length ? (
              <ul className="divide-y divide-white/5">
                {data.frustration.slice(0, 15).map((f, i) => (
                  <li key={i} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="text-foreground/90">
                        <span className={f.kind === "Ядосан клик" ? "font-semibold text-rose-300" : "font-semibold text-amber-300"}>{f.kind === "Ядосан клик" ? "😡 Ядосан клик" : "🫥 " + f.kind}</span>
                        {f.element && <span className="text-foreground/75"> върху „{f.element.slice(0, 60)}“</span>}
                      </p>
                      <a href={f.path} className="block truncate text-xs text-foreground/50 hover:underline">
                        на: {f.page}
                      </a>
                    </div>
                    <span className="shrink-0 text-xs text-foreground/55 tabular-nums">
                      {plural(f.count, "път", "пъти")} · {ago(f.last)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-center text-sm text-foreground/45">✅ Няма такива кликове.</p>
            )}
          </Panel>
        </div>
      </Section>

      {/* 8 */}
      <Section n={8} emoji="💬" title="Какво искат">
        <div className="grid gap-6 xl:grid-cols-3">
          <Panel emoji="🤖" title="Въпроси към AI асистента" explain="Какво са питали асистента — показва какво търсят и не намират сами.">
            {data.assistant.length ? (
              <ul className="max-h-96 divide-y divide-white/5 overflow-y-auto pr-1">
                {data.assistant.map((a, i) => (
                  <li key={i} className="py-2.5 text-sm">
                    <p className="text-foreground/90">„{a.message}“</p>
                    <p className="mt-0.5 text-xs text-foreground/50">{ago(a.at)}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-center text-sm text-foreground/45">Никой не е питал асистента.</p>
            )}
          </Panel>
          <Panel emoji="🙋" title="Поръчки" explain="Когато някой натисне „Поръчай“ (иска заглавие, което нямаме) или „Добави субтитри“.">
            {data.requests.length ? (
              <ul className="max-h-96 divide-y divide-white/5 overflow-y-auto pr-1">
                {data.requests.map((r, i) => (
                  <li key={i} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-foreground/90">
                        {r.what === "Заглавие" ? "🎬 Поръча заглавие" : "💬 Поръча субтитри"}
                        {r.ok === false && <span className="ml-2 text-xs text-rose-300">⚠️ не мина</span>}
                      </p>
                      <p className="truncate text-xs text-foreground/50">от: {r.page}</p>
                    </div>
                    <span className="shrink-0 text-xs text-foreground/50">{ago(r.at)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-center text-sm text-foreground/45">Няма поръчки.</p>
            )}
          </Panel>
          <Panel emoji="🎛️" title="Филтри в каталога" explain="Какви филтри слагат на страниците „Филми“ и „Сериали“ (жанр, година, подредба).">
            <BarList items={data.filters} empty="Никой не е филтрирал." />
            {data.otherActions.length > 0 && (
              <>
                <p className="mt-4 mb-2 text-xs font-semibold text-foreground/55">Други действия</p>
                <BarList items={data.otherActions} />
              </>
            )}
          </Panel>
        </div>
      </Section>

      {/* 9 */}
      <Section n={9} emoji="🕒" title="Посещения едно по едно" lead="Всеки ред е едно посещение. Не знаем кой е човекът — само какво е правил.">
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Panel emoji="🧾" title="Последни посещения" explain={`Най-новите са най-горе.${data.replays ? ` „🎥 запис“ = има видео запис на посещението в PostHog.` : ""}`}>
            <ul className="divide-y divide-white/5">
              {data.sessions.map((s) => (
                <li key={s.id} className="py-3 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <p className="font-medium text-foreground/90">
                      {s.device === "Телефон" ? "📱" : s.device === "Таблет" ? "📱" : "💻"} {s.device || "Устройство"}
                      <span className="font-normal text-foreground/55">
                        {" "}
                        · дойде от {s.source}
                        {s.country ? ` · ${s.country}` : ""}
                      </span>
                    </p>
                    <span className="text-xs text-foreground/50" title={dateTime(s.start)}>
                      {ago(s.start)} · стоя {duration(s.seconds)}
                      {s.replay && (
                        <a href={`${POSTHOG}/replay/${s.id}`} target="_blank" rel="noreferrer" className="ml-2 text-violet-300 hover:underline">
                          🎥 запис
                        </a>
                      )}
                    </span>
                  </div>
                  <p className="mt-0.5 text-foreground/70">
                    Влезе в <b className="font-medium text-foreground/85">{s.entry}</b>, отвори {plural(s.pages, "страница", "страници")}
                    {s.firstPlay ? (
                      <>
                        {" "}
                        и пусна <b className="font-medium text-foreground/85">„{s.firstPlay}“</b>
                        {s.plays > 1 ? ` (+ още ${s.plays - 1})` : ""}
                        {s.watched10 > 0 && <span className="text-emerald-300"> — гледа над 10 мин ✅</span>}
                      </>
                    ) : (
                      <span className="text-foreground/45"> и не пусна нищо</span>
                    )}
                    .
                  </p>
                </li>
              ))}
            </ul>
            {!data.sessions.length && <p className="py-6 text-center text-sm text-foreground/45">Няма посещения в този период.</p>}
          </Panel>
          <Panel emoji="📡" title="Какво се случва (последните 2 дни)" explain="Всяко действие на сайта едно след друго. „Посетител #ab12“ е едно и също посещение. 🟣 гледане · 🔵 търсене · 🟡 действие · 🔴 проблем.">
            <div className="max-h-[48rem] space-y-4 overflow-y-auto pr-1">
              {byDay(data.feed, (e) => e.at).map((group) => (
                <div key={group.day}>
                  <p className="sticky top-0 z-[1] bg-neutral-950/90 py-1 text-xs font-bold tracking-wide text-foreground/55 uppercase backdrop-blur">{group.day}</p>
                  <ul className="space-y-0.5">
                    {group.items.map((event, i) => (
                      <li key={i} className="flex items-start gap-2.5 rounded-lg px-1.5 py-1.5 text-sm hover:bg-white/[0.03]">
                        <span className="mt-0.5 shrink-0" aria-hidden>
                          {event.kind === "play" ? "🟣" : event.kind === "search" ? "🔵" : event.kind === "problem" ? "🔴" : event.kind === "action" ? "🟡" : "⚪"}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="leading-snug text-foreground/85">
                            <span className="text-foreground/50">Посетител #{event.sid.slice(-4)}</span> {event.text}
                          </p>
                          <p className="text-xs text-foreground/40">
                            {new Date(event.at).toLocaleTimeString("bg-BG", { hour: "2-digit", minute: "2-digit" })}
                            {event.device && ` · ${event.device}`}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </Section>

      <p className="flex flex-wrap items-center gap-2 text-xs text-foreground/45">
        Данните са от PostHog, обновени {ago(data.generatedAt)}. Пълните подробности и видео записите:{" "}
        <a href={POSTHOG} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-violet-300 hover:underline">
          отвори PostHog <ExternalLink size={11} />
        </a>
      </p>
    </div>
  );
}

function LiveNow({ data }: { data: AnalyticsData }) {
  const people = data.liveNow;
  return (
    <section className="rounded-2xl border border-emerald-300/20 bg-emerald-500/[0.07] p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <p className="flex items-center gap-2.5 text-lg font-semibold text-emerald-100">
          <span className="relative flex h-3 w-3">
            {people.length > 0 && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />}
            <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-400" />
          </span>
          {people.length === 0 ? "В момента няма никой на сайта" : people.length === 1 ? "1 човек е на сайта в момента" : `${people.length} души са на сайта в момента`}
        </p>
        <p className="text-sm text-foreground/60">{plural(data.live.lastHour, "посещение", "посещения")} през последния час</p>
      </div>
      {people.length > 0 && (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {people.map((p) => (
            <li key={p.id} className="rounded-xl bg-black/20 px-3 py-2 text-sm text-foreground/85">
              {p.device === "Телефон" ? "📱" : "💻"} разглежда <b className="font-medium">{p.page}</b>
              <span className="block text-xs text-foreground/50">
                тук е от {plural(p.minutes, "минута", "минути")} · дошъл от {p.source}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
