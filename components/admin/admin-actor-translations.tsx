"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader } from "@/components/ui/loader";
import { AdminNav } from "@/components/admin/admin-shared";
import { BigStat, PageIntro, Panel, ProgressRow, Section, Summary, plural, type Tone } from "@/components/admin/admin-ui";

type Progress = { done: number; last24h: number; last7d: number };
type LocaleStats = Progress & { locale: string; biographies: number; placesOfBirth: number };
type CatalogStats = { actors: number; locales: LocaleStats[]; complete: Progress; checked: string };
type TitleLocale = { locale: string; titles: number; descriptions: number; posters: number; logos: number; trailers: number; last24h: number; last7d: number };
type EpisodeLocale = { locale: string; titles: number; descriptions: number; last24h: number; last7d: number };
type TitleStats = { titles: number; locales: TitleLocale[]; episodes?: { episodes: number; locales: EpisodeLocale[] }; bgAudio?: number; checked: string };
type Response = {
  movies: CatalogStats | null;
  series: CatalogStats | null;
  titles?: { movies: TitleStats | null; series: TitleStats | null };
};

// The site is Bulgarian + English; English is the actors' own data.
const SHOWN_LOCALES = ["bg"];

const number = (value: number) => value.toLocaleString("bg-BG");
const percent = (part: number, whole: number) => (whole > 0 ? `${((part / whole) * 100).toFixed(1)}%` : "—");

/**
 * Admin only: /admin/actors — how many actors are already translated into
 * Bulgarian, per catalog, and how
 * many of them were done in the last 24 hours / 7 days.
 * /api/admin/actor-translations checks the caller; anyone else gets nothing.
 */
export function AdminActorTranslations() {
  const [state, setState] = useState<{ status: "loading" } | { status: "forbidden" } | { status: "error" } | { status: "ok"; data: Response }>({ status: "loading" });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/actor-translations", { cache: "no-store" });
      if (response.status === 403) return setState({ status: "forbidden" });
      if (!response.ok) return setState({ status: "error" });
      setState({ status: "ok", data: (await response.json()) as Response });
    } catch {
      setState({ status: "error" });
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load
    void load();
  }, [load]);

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
          emoji="🇧🇬"
          title="Преводи"
          lead="Колко от каталога вече е на български: имената на актьорите, заглавията и описанията на филмите и сериалите, епизодите. Преводите се правят автоматично всеки ден — тук виждаш докъде са стигнали."
          help={
            <>
              <p>Всяка лента показва колко е готово. Когато стигне 100%, става зелена.</p>
              <p>
                <b>Нови за 24 ч / 7 дни</b> = колко са преведени наскоро. Ако е 0 няколко дни подред, значи преводачът е спрял и трябва да се провери.
              </p>
              <p>„Ще е готово след около…“ е само прогноза по темпото от последните 7 дни.</p>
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
      {state.status === "error" && <p className="px-4 py-24 text-center text-foreground/55">😴 Услугите не отговориха (може би се събуждат). Опитай пак след минутка с „Обнови“.</p>}
      {state.status === "ok" && <Body data={state.data} />}
    </div>
  );
}

/** "~12 дни" from what's left and the last 7 days' pace. */
function eta(left: number, last7d: number) {
  if (left <= 0) return "✅ готово";
  if (last7d <= 0) return "⏸️ напоследък не напредва";
  const days = Math.ceil(left / (last7d / 7));
  if (days <= 1) return "около 1 ден";
  if (days < 60) return `около ${days} дни`;
  return `около ${Math.round(days / 30)} месеца`;
}

function Body({ data }: { data: Response }) {
  const catalogs = [data.movies, data.series].filter((c): c is CatalogStats => c !== null);
  const actors = catalogs.reduce((a, c) => a + c.actors, 0);
  const actorsDone = catalogs.reduce((a, c) => a + c.complete.done, 0);
  const actors24 = catalogs.reduce((a, c) => a + c.complete.last24h, 0);
  const actors7 = catalogs.reduce((a, c) => a + c.complete.last7d, 0);
  const mt = data.titles?.movies ?? null;
  const st = data.titles?.series ?? null;
  const bgOf = (s: TitleStats | null) => s?.locales.find((l) => l.locale === "bg");
  const mBg = bgOf(mt);
  const sBg = bgOf(st);
  const ep = st?.episodes;
  const epBg = ep?.locales.find((l) => l.locale === "bg");

  const items: { tone: Tone; text: React.ReactNode }[] = [];
  if (actors) {
    items.push({
      tone: actorsDone >= actors ? "good" : actors7 > 0 ? "info" : "warn",
      text: (
        <>
          Актьори: преведени са <b>{number(actorsDone)} от {number(actors)}</b> ({percent(actorsDone, actors)}). За последните 7 дни: <b>+{number(actors7)}</b>. Ще е готово след {eta(actors - actorsDone, actors7)}.
        </>
      ),
    });
  }
  if (mt && mBg) items.push({ tone: mBg.titles >= mt.titles ? "good" : "info", text: <>Филми: <b>{number(mBg.titles)} от {number(mt.titles)}</b> имат българско заглавие ({percent(mBg.titles, mt.titles)}).</> });
  if (st && sBg) items.push({ tone: sBg.titles >= st.titles ? "good" : "info", text: <>Сериали: <b>{number(sBg.titles)} от {number(st.titles)}</b> имат българско заглавие ({percent(sBg.titles, st.titles)}).</> });
  if (ep && epBg) items.push({ tone: "info", text: <>Епизоди: <b>{number(epBg.titles)} от {number(ep.episodes)}</b> имат българско име ({percent(epBg.titles, ep.episodes)}). Ще е готово след {eta(ep.episodes - epBg.titles, epBg.last7d)}.</> });
  if (mt?.bgAudio !== undefined) items.push({ tone: "info", text: <>🇧🇬 <b>{plural(mt.bgAudio, "филм е", "филма са")}</b> с български дублаж (БГ аудио).</> });
  const stalled = actors7 === 0 && actors > actorsDone;
  if (stalled) items.push({ tone: "bad", text: <>Преводачът на актьори <b>не е превел нищо за 7 дни</b> — вероятно е спрял. Провери tools/translations-backfill в PM2.</> });

  return (
    <div className="mt-6 space-y-10">
      <Summary items={items} />

      <Section n={1} emoji="🎭" title="Актьори" lead="Име, биография и място на раждане на български.">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <BigStat emoji="✅" label="Преведени" value={number(actorsDone)} explain={`${percent(actorsDone, actors)} от всички ${number(actors)} актьори`} accent />
          <BigStat emoji="🆕" label="Нови за 24 часа" value={`+${number(actors24)}`} explain="преведени през последното денонощие" />
          <BigStat emoji="📅" label="Нови за 7 дни" value={`+${number(actors7)}`} explain="преведени през последната седмица" />
          <BigStat emoji="⏳" label="Остават" value={number(Math.max(0, actors - actorsDone))} explain={`Ще е готово след ${eta(actors - actorsDone, actors7)}.`} />
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <ActorCatalog title="Актьори от филмите" emoji="🎞️" stats={data.movies} />
          <ActorCatalog title="Актьори от сериалите" emoji="📺" stats={data.series} />
        </div>
        <p className="text-xs text-foreground/45">Един актьор може да играе и във филм, и в сериал — тогава се брои и на двете места.</p>
      </Section>

      <Section n={2} emoji="🎬" title="Филми и сериали" lead="Българско заглавие, описание, постер, лого и трейлър.">
        <div className="grid gap-6 lg:grid-cols-2">
          <TitlesPanel title="Филми" emoji="🎞️" stats={mt} />
          <TitlesPanel title="Сериали" emoji="📺" stats={st} />
        </div>
      </Section>

      <Section n={3} emoji="📼" title="Епизоди и БГ аудио">
        <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
          <Panel emoji="📼" title="Епизоди на сериалите" explain="Име и описание на всеки епизод на български.">
            {ep && epBg ? (
              <div className="space-y-4">
                <ProgressRow label="Име на епизода" done={epBg.titles} total={ep.episodes} />
                <ProgressRow label="Описание на епизода" done={epBg.descriptions} total={ep.episodes} />
                <p className="text-sm text-foreground/70">
                  Нови: <b className="text-emerald-300">+{number(epBg.last24h)}</b> за 24 часа · <b className="text-emerald-300">+{number(epBg.last7d)}</b> за 7 дни · готово след {eta(ep.episodes - epBg.titles, epBg.last7d)}
                </p>
              </div>
            ) : (
              <p className="text-sm text-foreground/55">😴 Услугата не отговори.</p>
            )}
          </Panel>
          <Panel emoji="🇧🇬" title="Филми с БГ аудио" explain="Филми с български дублаж — показват се във филтъра „БГ аудио“.">
            {mt?.bgAudio !== undefined ? (
              <div>
                <p className="font-display text-4xl font-semibold text-foreground tabular-nums">{number(mt.bgAudio)}</p>
                <p className="mt-1 text-sm text-foreground/60">
                  {percent(mt.bgAudio, mt.titles)} от всички {number(mt.titles)} филма
                </p>
              </div>
            ) : (
              <p className="text-sm text-foreground/55">😴 Услугата не отговори.</p>
            )}
          </Panel>
        </div>
      </Section>
    </div>
  );
}

function ActorCatalog({ title, emoji, stats }: { title: string; emoji: string; stats: CatalogStats | null }) {
  if (!stats) {
    return (
      <Panel emoji={emoji} title={title}>
        <p className="text-sm text-foreground/55">😴 Услугата не отговори.</p>
      </Panel>
    );
  }
  const bg = stats.locales.find((l) => SHOWN_LOCALES.includes(l.locale));
  return (
    <Panel emoji={emoji} title={title} explain={`Общо ${number(stats.actors)} актьори. „Напълно готов“ = има и име, и биография, и място на раждане.`}>
      <div className="space-y-4">
        <ProgressRow label="Напълно готови" done={stats.complete.done} total={stats.actors} />
        {bg && (
          <>
            <ProgressRow label="Име на български" done={bg.done} total={stats.actors} />
            <ProgressRow label="Биография на български" done={bg.biographies} total={stats.actors} />
            <ProgressRow label="Място на раждане" done={bg.placesOfBirth} total={stats.actors} />
          </>
        )}
        <p className="text-sm text-foreground/70">
          Нови: <b className="text-emerald-300">+{number(stats.complete.last24h)}</b> за 24 часа · <b className="text-emerald-300">+{number(stats.complete.last7d)}</b> за 7 дни
        </p>
      </div>
    </Panel>
  );
}

function TitlesPanel({ title, emoji, stats }: { title: string; emoji: string; stats: TitleStats | null }) {
  if (!stats) {
    return (
      <Panel emoji={emoji} title={title}>
        <p className="text-sm text-foreground/55">😴 Услугата не отговори.</p>
      </Panel>
    );
  }
  const bg = stats.locales.find((l) => l.locale === "bg");
  return (
    <Panel emoji={emoji} title={`${title} — ${plural(stats.titles, "заглавие", "заглавия")} в каталога`} explain="Колко от тях вече имат всяко нещо на български.">
      {bg ? (
        <div className="space-y-4">
          <ProgressRow label="Заглавие на български" done={bg.titles} total={stats.titles} />
          <ProgressRow label="Описание на български" done={bg.descriptions} total={stats.titles} />
          <ProgressRow label="Постер на български" done={bg.posters} total={stats.titles} hint="Не всеки филм има български постер — 100% тук не е възможно." />
          <ProgressRow label="Лого на български" done={bg.logos} total={stats.titles} />
          <ProgressRow label="Трейлър на български" done={bg.trailers} total={stats.titles} />
          <p className="text-sm text-foreground/70">
            Нови: <b className="text-emerald-300">+{number(bg.last24h)}</b> за 24 часа · <b className="text-emerald-300">+{number(bg.last7d)}</b> за 7 дни
          </p>
        </div>
      ) : (
        <p className="text-sm text-foreground/55">Още няма преводи.</p>
      )}
    </Panel>
  );
}
