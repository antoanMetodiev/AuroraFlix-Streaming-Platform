"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader } from "@/components/ui/loader";
import { AdminNav } from "@/components/admin/admin-shared";
import { BarList, TrendChart, fmt } from "@/components/admin/admin-analytics-charts";
import { BigStat, PageIntro, Panel, Section, Summary, dayLabel, type Tone } from "@/components/admin/admin-ui";
import type { CloudflareUsage } from "@/lib/cloudflare-usage";

type State = { status: "loading" } | { status: "forbidden" } | { status: "not-configured" } | { status: "error" } | { status: "ok"; data: CloudflareUsage };

const millions = (n: number) => `${(n / 1_000_000).toLocaleString("bg-BG", { maximumFractionDigits: 2 })} млн`;
const usd = (n: number) => `$${n.toFixed(2)}`;
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
const bytes = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : `${Math.round(n / 1e6)} MB`);
const STATUS: Record<string, string> = {
  success: "Успешни",
  clientDisconnected: "Посетителят затвори преди отговора",
  exceededResources: "Спрени — надхвърлен лимит (1102)",
  scriptThrewException: "Грешка в кода",
  exceededCpu: "Спрени — твърде много CPU",
  internal: "Вътрешна грешка на Cloudflare",
};

/**
 * Admin only: /admin/cloudflare — where the site stands against the Workers
 * Paid allowance this month (requests, CPU), what it will cost, and how the
 * traffic looks. /api/admin/cloudflare checks the caller and holds the token.
 */
export function AdminCloudflareDashboard() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (fresh = false) => {
    try {
      const response = await fetch(`/api/admin/cloudflare${fresh ? "?fresh" : ""}`, { cache: "no-store" });
      if (response.status === 403) return setState({ status: "forbidden" });
      if (response.status === 503) return setState({ status: "not-configured" });
      if (!response.ok) return setState({ status: "error" });
      setState({ status: "ok", data: (await response.json()) as CloudflareUsage });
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
    await load(true);
    setRefreshing(false);
  };

  return (
    <div className="mx-auto max-w-[100rem] px-4 pt-6 pb-16 sm:px-6">
      <AdminNav />
      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <PageIntro
          emoji="☁️"
          title="Cloudflare"
          lead="Колко от месечния лимит на Workers Paid е изхарчен, колко ще струва месецът и как изглежда трафикът. Данните идват от Cloudflare с около 5 минути закъснение."
          help={
            <>
              <p>
                <b>Заявка</b> = всяко отваряне на страница или API адрес от сайта, което минава през Worker-а (картинки и статични файлове не се броят).
              </p>
              <p>
                <b>CPU време</b> = колко милисекунди процесорът на Cloudflare е смятал за нас. Чакането на Oracle/Render не се брои — само реалната работа.
              </p>
              <p>
                Планът ($5 на месец) включва <b>10 млн заявки</b> и <b>30 млн ms CPU</b>. Над това Cloudflare таксува: $0.30 за всеки милион заявки и $0.02 за всеки милион ms CPU. Няма таван — плаща се всичко.
              </p>
              <p>Месецът се брои от 4-то число (денят на покупката).</p>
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

      {state.status === "loading" && <Loader className="min-h-[50vh]" />}
      {state.status === "forbidden" && <p className="px-4 py-24 text-center text-foreground/55">Тази страница не е достъпна.</p>}
      {state.status === "not-configured" && (
        <div className="mx-auto mt-16 max-w-xl rounded-2xl border border-amber-300/25 bg-amber-500/10 p-6 text-sm text-amber-100">
          <p className="font-semibold">⚠️ Липсва ключът за Cloudflare.</p>
          <p className="mt-2 text-amber-100/80">
            Създай API token в Cloudflare (My Profile → API Tokens) само с „Account Analytics: Read“ и „Zone Analytics: Read“ и го сложи на сайта като secret <code>CF_ANALYTICS_TOKEN</code>.
          </p>
        </div>
      )}
      {state.status === "error" && <p className="px-4 py-24 text-center text-foreground/55">😕 Cloudflare не отговори. Опитай пак след малко с „Обнови“.</p>}
      {state.status === "ok" && <Dashboard data={state.data} />}
    </div>
  );
}

/** A big meter: used / included, with the month's forecast marked on it. */
function Meter({ label, used, forecast, included, unit }: { label: string; used: number; forecast: number; included: number; unit: string }) {
  const usedPct = pct(used, included);
  const forecastPct = pct(forecast, included);
  const tone = forecastPct >= 100 ? "bg-rose-400" : forecastPct >= 75 ? "bg-amber-400" : "bg-emerald-400";
  const scale = Math.max(100, forecastPct * 1.05);
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-foreground/80">{label}</p>
        <p className="text-sm text-foreground/70 tabular-nums">
          <span className="font-display text-2xl font-semibold text-foreground">{usedPct}%</span> от лимита
        </p>
      </div>
      <div className="relative mt-3 h-5 overflow-hidden rounded-full bg-white/[0.07]">
        <div className={`absolute inset-y-0 left-0 ${tone} opacity-30`} style={{ width: `${(Math.min(forecastPct, scale) / scale) * 100}%` }} />
        <div className={`absolute inset-y-0 left-0 rounded-full ${tone}`} style={{ width: `${(Math.min(usedPct, scale) / scale) * 100}%` }} />
        <div className="absolute inset-y-0 w-0.5 bg-white/80" style={{ left: `${(100 / scale) * 100}%` }} title="Лимит на плана" />
      </div>
      <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-foreground/60 tabular-nums">
        <span>
          Изразходвано: <b className="text-foreground">{millions(used)}</b> {unit} от {millions(included)}
        </span>
        <span>
          Прогноза за месеца: <b className="text-foreground">{millions(forecast)}</b> ({forecastPct}%)
        </span>
      </div>
    </div>
  );
}

function Dashboard({ data }: { data: CloudflareUsage }) {
  const { month, plan } = data;
  const end = new Date(month.periodEnd);
  const daysLeft = Math.max(0, Math.ceil(month.totalDays - month.elapsedDays));
  const cpuForecastPct = pct(month.forecastCpuMs, plan.includedCpuMs);
  const reqForecastPct = pct(month.forecastRequests, plan.includedRequests);
  const last30 = data.days.slice(-30);
  const zone30 = data.zoneDays.slice(-30);
  const zoneReq = zone30.reduce((s, d) => s + d.requests, 0);
  const zoneCached = zone30.reduce((s, d) => s + d.cachedRequests, 0);
  const zoneBytes = zone30.reduce((s, d) => s + d.bytes, 0);
  const totalStatus = data.statuses.reduce((s, x) => s + x.requests, 0);
  const failed = data.statuses.filter((s) => s.status !== "success" && s.status !== "clientDisconnected").reduce((s, x) => s + x.requests, 0);

  const items: { tone: Tone; text: React.ReactNode }[] = [];
  items.push(
    cpuForecastPct >= 100
      ? { tone: "bad", text: <>CPU времето ще мине лимита този месец (~{cpuForecastPct}%). Над лимита се плаща ~{usd(month.forecastCost.cpuUsd)} отгоре.</> }
      : cpuForecastPct >= 75
        ? { tone: "warn", text: <>CPU времето е близо до лимита: прогнозата е {cpuForecastPct}% до края на месеца.</> }
        : { tone: "good", text: <>CPU времето е в лимита: прогнозата е {cpuForecastPct}% до края на месеца.</> }
  );
  items.push(
    reqForecastPct >= 100
      ? { tone: "bad", text: <>Заявките ще минат лимита (~{reqForecastPct}%).</> }
      : { tone: "good", text: <>Заявките са далеч от лимита: прогноза {reqForecastPct}% от 10 млн.</> }
  );
  items.push({
    tone: month.forecastCost.totalUsd > plan.baseUsd + 0.01 ? "warn" : "good",
    text: (
      <>
        Очаквана сметка за месеца: <b>{usd(month.forecastCost.totalUsd)}</b> (досега {usd(month.costSoFar.totalUsd)}). Остават {daysLeft} дни до {end.toLocaleDateString("bg-BG")}.
      </>
    ),
  });
  if (month.exceeded > 0) items.push({ tone: "warn", text: <>{fmt(month.exceeded)} заявки този месец са спрени с „надхвърлен лимит“ (грешка 1102).</> });

  return (
    <div className="mt-6 space-y-8">
      <Summary items={items} />

      <Section n={1} emoji="📏" title="Къде съм спрямо лимита" lead={`Месецът е от ${new Date(month.periodStart).toLocaleDateString("bg-BG")} до ${end.toLocaleDateString("bg-BG")}. Плътната лента е изразходваното, бледата — прогнозата до края, бялата черта — лимитът.`}>
        <div className="grid gap-4 lg:grid-cols-2">
          <Meter label="⚡ CPU време" used={month.cpuMs} forecast={month.forecastCpuMs} included={plan.includedCpuMs} unit="ms" />
          <Meter label="📨 Заявки" used={month.requests} forecast={month.forecastRequests} included={plan.includedRequests} unit="заявки" />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <BigStat emoji="💵" label="Сметка досега" value={usd(month.costSoFar.totalUsd)} explain={`$${plan.baseUsd} план + надвишаване ${usd(month.costSoFar.requestsUsd + month.costSoFar.cpuUsd)}`} />
          <BigStat emoji="🔮" label="Очаквана сметка" value={usd(month.forecastCost.totalUsd)} explain="Ако трафикът остане като последните 7 дни." accent />
          <BigStat emoji="⏱️" label="CPU на заявка" value={`${month.avgCpuMsPerRequest.toFixed(1)} ms`} explain="Средно. Топла заявка е 25–60 ms, студен старт 400–900 ms." />
          <BigStat emoji="📅" label="Остават" value={`${daysLeft} дни`} explain={`до новия месец (${end.toLocaleDateString("bg-BG")})`} />
        </div>
      </Section>

      <Section n={2} emoji="📈" title="По дни" lead="Последните 30 дни. Задръж мишката върху графиката за точното число.">
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel emoji="⚡" title="CPU време на ден (секунди)" explain={`За да се побереш в лимита, трябват под ~${fmt(plan.includedCpuMs / 30 / 1000)} секунди на ден.`}>
            <TrendChart metricLabel="CPU секунди" points={last30.map((d) => ({ label: dayLabel(d.date), value: d.cpuMs / 1000 }))} />
          </Panel>
          <Panel emoji="📨" title="Заявки на ден" explain={`Лимитът е ~${fmt(plan.includedRequests / 30)} заявки на ден.`}>
            <TrendChart metricLabel="Заявки" points={last30.map((d) => ({ label: dayLabel(d.date), value: d.requests }))} />
          </Panel>
        </div>
      </Section>

      <Section n={3} emoji="🕐" title="Последните 48 часа" lead="CPU по часове — тук се виждат пиковете (ботове, студени стартове).">
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel emoji="⚡" title="CPU секунди на час">
            <TrendChart metricLabel="CPU секунди" points={data.hours.map((h) => ({ label: hourLabel(h.hour), value: h.cpuMs / 1000 }))} />
          </Panel>
          <Panel emoji="🐢" title="Най-бавните заявки (P99, ms CPU)" explain="1% от заявките в часа са по-бавни от това. Високо = студени стартове.">
            <TrendChart metricLabel="P99 ms" points={data.hours.map((h) => ({ label: hourLabel(h.hour), value: h.p99 }))} />
          </Panel>
        </div>
      </Section>

      <Section n={4} emoji="🩺" title="Как завършват заявките" lead="Последните 31 дни.">
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel emoji="✅" title="Резултат" explain={`${pct(failed, totalStatus)}% са неуспешни (без затворените от посетителя).`}>
            <BarList items={data.statuses.map((s) => ({ name: STATUS[s.status] ?? s.status, value: s.requests }))} total={totalStatus} />
          </Panel>
          <Panel emoji="🌍" title="Целият домейн (30 дни)" explain="Всичко към auroraflix.cloud — и статичните файлове. Тук няма лимит на Free плана.">
            <BarList
              items={[
                { name: "Всички заявки", value: zoneReq },
                { name: "От кеша на Cloudflare", value: zoneCached, hint: `${pct(zoneCached, zoneReq)}%` },
                { name: "Уникални посетители (сума по дни)", value: zone30.reduce((s, d) => s + d.uniques, 0) },
                { name: "Блокирани заплахи", value: zone30.reduce((s, d) => s + d.threats, 0) },
              ]}
            />
            <p className="mt-3 text-xs text-foreground/55">Трафик: {bytes(zoneBytes)} за 30 дни (безплатен, без лимит).</p>
          </Panel>
        </div>
      </Section>

      <p className="text-xs text-foreground/40">Данни към {new Date(data.fetchedAt).toLocaleString("bg-BG")}</p>
    </div>
  );
}

function hourLabel(iso: string) {
  const d = new Date(iso);
  return `${d.toLocaleDateString("bg-BG", { day: "numeric", month: "short" })} ${String(d.getHours()).padStart(2, "0")}:00`;
}
