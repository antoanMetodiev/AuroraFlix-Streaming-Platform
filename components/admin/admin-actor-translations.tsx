"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader } from "@/components/ui/loader";

type Progress = { done: number; last24h: number; last7d: number };
type LocaleStats = Progress & { locale: string; biographies: number; placesOfBirth: number };
type CatalogStats = { actors: number; locales: LocaleStats[]; allNonBg: Progress; checked: string };
type TitleLocale = { locale: string; titles: number; descriptions: number; posters: number; logos: number; trailers: number; last24h: number; last7d: number };
type EpisodeLocale = { locale: string; titles: number; descriptions: number; last24h: number; last7d: number };
type TitleStats = { titles: number; locales: TitleLocale[]; episodes?: { episodes: number; locales: EpisodeLocale[] }; bgAudio?: number; checked: string };
type Response = {
  movies: CatalogStats | null;
  series: CatalogStats | null;
  titles?: { movies: TitleStats | null; series: TitleStats | null };
};

const LOCALE_NAME: Record<string, string> = { bg: "Български", el: "Гръцки", es: "Испански" };
// Bulgarian isn't tracked here — only the other languages.
const SHOWN_LOCALES = ["el", "es"];

const number = (value: number) => value.toLocaleString("bg-BG");
const percent = (part: number, whole: number) => (whole > 0 ? `${((part / whole) * 100).toFixed(1)}%` : "—");

/**
 * Admin only: /admin/actors — how many actors are already translated into
 * every language except Bulgarian (Greek + Spanish), per catalog, and how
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
      <p className="inline-flex items-center gap-2 rounded-full border border-violet-300/30 bg-violet-500/15 px-3 py-1 text-xs font-bold tracking-wide text-violet-200 uppercase">
        🛠 Админ
      </p>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">Преводи</h1>
          <p className="mt-1 text-sm text-foreground/55">Актьори, заглавия, епизоди и БГ аудио — какво е готово и колко ново е добавено.</p>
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
      {state.status === "error" && <p className="px-4 py-24 text-center text-foreground/55">Услугите не отговориха (може би се събуждат). Опитай пак след малко.</p>}
      {state.status === "ok" && (
        <>
          <SectionHeading title="Актьори" note="Преведени на всички езици без български (гръцки + испански)." />
          <Totals data={state.data} />
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Catalog title="Филми" stats={state.data.movies} />
            <Catalog title="Сериали" stats={state.data.series} />
          </div>

          <SectionHeading title="Заглавия" note="Преведено заглавие, описание и локализирани постер, лого и трейлър — по език." />
          <div className="mt-4 grid gap-6 lg:grid-cols-2">
            <TitlesCard title="Филми" stats={state.data.titles?.movies ?? null} />
            <TitlesCard title="Сериали" stats={state.data.titles?.series ?? null} />
          </div>

          <div className="mt-10 grid gap-6 lg:grid-cols-[2fr_1fr]">
            <div>
              <SectionHeading title="Епизоди" note="Преведени имена и описания на епизодите на сериалите." flush />
              <EpisodesCard stats={state.data.titles?.series ?? null} />
            </div>
            <div>
              <SectionHeading title="БГ аудио" note="Филми с български дублаж (филтърът „БГ аудио“)." flush />
              <BgAudioCard stats={state.data.titles?.movies ?? null} />
            </div>
          </div>

          <p className="mt-6 text-xs text-foreground/40">
            „Нови“ = записани през последните 24 часа / 7 дни (и редове, обновени наново). Един актьор може да е и във филмите, и в сериалите — тогава се брои и в двата каталога. БГ аудио няма дата, затова е само общ брой.
          </p>
        </>
      )}
    </div>
  );
}

function Totals({ data }: { data: Response }) {
  const catalogs = [data.movies, data.series].filter((c): c is CatalogStats => c !== null);
  const sum = (pick: (c: CatalogStats) => number) => catalogs.reduce((total, c) => total + pick(c), 0);
  const actors = sum((c) => c.actors);
  const done = sum((c) => c.allNonBg.done);
  return (
    <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Tile label="Преведени (общо)" value={number(done)} hint={`${percent(done, actors)} от ${number(actors)}`} accent />
      <Tile label="Нови за 24 ч" value={`+${number(sum((c) => c.allNonBg.last24h))}`} />
      <Tile label="Нови за 7 дни" value={`+${number(sum((c) => c.allNonBg.last7d))}`} />
      <Tile label="Остават" value={number(Math.max(0, actors - done))} />
    </div>
  );
}

function Tile({ label, value, hint, accent }: { label: string; value: string; hint?: string; accent?: boolean }) {
  return (
    <div className={`rounded-2xl border p-4 ${accent ? "border-violet-300/30 bg-violet-500/10" : "border-white/10 bg-white/[0.03]"}`}>
      <p className="text-xs font-medium tracking-wide text-foreground/50 uppercase">{label}</p>
      <p className="mt-1 font-display text-2xl font-semibold text-foreground tabular-nums sm:text-3xl">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-foreground/50 tabular-nums">{hint}</p>}
    </div>
  );
}

function Catalog({ title, stats }: { title: string; stats: CatalogStats | null }) {
  if (!stats) {
    return (
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <h2 className="text-lg font-semibold text-foreground">{title}</h2>
        <p className="mt-2 text-sm text-foreground/55">Услугата не отговори.</p>
      </section>
    );
  }
  const { actors, allNonBg } = stats;
  const share = actors > 0 ? Math.min(100, (allNonBg.done / actors) * 100) : 0;
  const locales = stats.locales.filter((l) => SHOWN_LOCALES.includes(l.locale));

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold text-foreground">{title}</h2>
        <p className="text-sm text-foreground/55 tabular-nums">
          {number(allNonBg.done)} / {number(actors)} · {percent(allNonBg.done, actors)}
        </p>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-violet-400" style={{ width: `${share}%` }} />
      </div>
      <p className="mt-2 text-sm text-foreground/70 tabular-nums">
        Нови: <span className="font-semibold text-emerald-300">+{number(allNonBg.last24h)}</span> за 24 ч ·{" "}
        <span className="font-semibold text-emerald-300">+{number(allNonBg.last7d)}</span> за 7 дни
      </p>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-left text-xs text-foreground/45 uppercase">
              <th className="py-2 pr-3 font-medium">Език</th>
              <th className="py-2 pr-3 text-right font-medium">Имена</th>
              <th className="py-2 pr-3 text-right font-medium">Биографии</th>
              <th className="py-2 pr-3 text-right font-medium">Месторождение</th>
              <th className="py-2 text-right font-medium">24 ч / 7 д</th>
            </tr>
          </thead>
          <tbody>
            {locales.map((l) => (
              <tr key={l.locale} className="border-t border-white/5 text-foreground/80">
                <td className="py-2 pr-3">{LOCALE_NAME[l.locale] ?? l.locale}</td>
                <td className="py-2 pr-3 text-right">{number(l.done)}</td>
                <td className="py-2 pr-3 text-right">{number(l.biographies)}</td>
                <td className="py-2 pr-3 text-right">{number(l.placesOfBirth)}</td>
                <td className="py-2 text-right text-emerald-300/90">
                  +{number(l.last24h)} / +{number(l.last7d)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function SectionHeading({ title, note, flush }: { title: string; note: string; flush?: boolean }) {
  return (
    <div className={flush ? "" : "mt-10"}>
      <h2 className="font-display text-xl font-semibold text-foreground sm:text-2xl">{title}</h2>
      <p className="mt-0.5 text-sm text-foreground/55">{note}</p>
    </div>
  );
}

function Unavailable({ title }: { title?: string }) {
  return (
    <section className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      {title && <h3 className="text-lg font-semibold text-foreground">{title}</h3>}
      <p className={`${title ? "mt-2 " : ""}text-sm text-foreground/55`}>Услугата не отговори.</p>
    </section>
  );
}

function TitlesCard({ title, stats }: { title: string; stats: TitleStats | null }) {
  if (!stats) return <Unavailable title={title} />;
  const bg = stats.locales.find((l) => l.locale === "bg");
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-lg font-semibold text-foreground">{title}</h3>
        <p className="text-sm text-foreground/55 tabular-nums">{number(stats.titles)} в каталога</p>
      </div>
      {bg && (
        <>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-violet-400" style={{ width: `${Math.min(100, stats.titles > 0 ? (bg.titles / stats.titles) * 100 : 0)}%` }} />
          </div>
          <p className="mt-2 text-sm text-foreground/70 tabular-nums">
            БГ заглавие: <span className="font-semibold text-foreground">{number(bg.titles)}</span> · {percent(bg.titles, stats.titles)}
          </p>
        </>
      )}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-left text-xs text-foreground/45 uppercase">
              <th className="py-2 pr-3 font-medium">Език</th>
              <th className="py-2 pr-3 text-right font-medium">Заглавия</th>
              <th className="py-2 pr-3 text-right font-medium">Описания</th>
              <th className="py-2 pr-3 text-right font-medium">Постери</th>
              <th className="py-2 pr-3 text-right font-medium">Лога</th>
              <th className="py-2 pr-3 text-right font-medium">Трейлъри</th>
              <th className="py-2 text-right font-medium">24 ч / 7 д</th>
            </tr>
          </thead>
          <tbody>
            {stats.locales.map((l) => (
              <tr key={l.locale} className="border-t border-white/5 text-foreground/80">
                <td className="py-2 pr-3">{LOCALE_NAME[l.locale] ?? l.locale}</td>
                <td className="py-2 pr-3 text-right">{number(l.titles)}</td>
                <td className="py-2 pr-3 text-right">{number(l.descriptions)}</td>
                <td className="py-2 pr-3 text-right">{number(l.posters)}</td>
                <td className="py-2 pr-3 text-right">{number(l.logos)}</td>
                <td className="py-2 pr-3 text-right">{number(l.trailers)}</td>
                <td className="py-2 text-right text-emerald-300/90">
                  +{number(l.last24h)} / +{number(l.last7d)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function EpisodesCard({ stats }: { stats: TitleStats | null }) {
  const episodes = stats?.episodes;
  if (!episodes) return <Unavailable />;
  return (
    <section className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <p className="text-sm text-foreground/55 tabular-nums">{number(episodes.episodes)} епизода в каталога</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-left text-xs text-foreground/45 uppercase">
              <th className="py-2 pr-3 font-medium">Език</th>
              <th className="py-2 pr-3 text-right font-medium">Имена</th>
              <th className="py-2 pr-3 text-right font-medium">Описания</th>
              <th className="py-2 pr-3 text-right font-medium">Дял</th>
              <th className="py-2 text-right font-medium">24 ч / 7 д</th>
            </tr>
          </thead>
          <tbody>
            {episodes.locales.map((l) => (
              <tr key={l.locale} className="border-t border-white/5 text-foreground/80">
                <td className="py-2 pr-3">{LOCALE_NAME[l.locale] ?? l.locale}</td>
                <td className="py-2 pr-3 text-right">{number(l.titles)}</td>
                <td className="py-2 pr-3 text-right">{number(l.descriptions)}</td>
                <td className="py-2 pr-3 text-right">{percent(l.titles, episodes.episodes)}</td>
                <td className="py-2 text-right text-emerald-300/90">
                  +{number(l.last24h)} / +{number(l.last7d)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function BgAudioCard({ stats }: { stats: TitleStats | null }) {
  if (!stats || stats.bgAudio === undefined) return <Unavailable />;
  return (
    <div className="mt-4">
      <Tile label="Филми с БГ аудио" value={number(stats.bgAudio)} hint={`${percent(stats.bgAudio, stats.titles)} от ${number(stats.titles)}`} accent />
    </div>
  );
}
