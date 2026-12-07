"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader } from "@/components/ui/loader";
import { AdminNav } from "@/components/admin/admin-shared";
import { BarList, TrendChart } from "@/components/admin/admin-analytics-charts";
import { BigStat, PageIntro, Panel, Section, Summary, type Tone } from "@/components/admin/admin-ui";
import { ORACLE_FREE, bucket, formatBytes, containerLabel, containerProblem, idleCheck, level, share, statusText, type Level } from "@/lib/oracle-vm-calc";
import type { OracleVm, VmContainer } from "@/lib/oracle-vm";

type State = { status: "loading" } | { status: "forbidden" } | { status: "unavailable" } | { status: "error" } | { status: "ok"; data: OracleVm };

const REFRESH_MS = 60_000;
const gb = formatBytes;
const size = formatBytes;
const rate = (bps: number) => (bps >= 1e6 ? `${(bps / 1e6).toLocaleString("bg-BG", { maximumFractionDigits: 1 })} MB/s` : `${Math.round(bps / 1e3).toLocaleString("bg-BG")} KB/s`);
const pctText = (n: number) => `${n.toLocaleString("bg-BG", { maximumFractionDigits: 1 })}%`;
const BAR: Record<Level, string> = { good: "bg-emerald-400", warn: "bg-amber-400", bad: "bg-rose-400" };
const TEXT: Record<Level, string> = { good: "text-emerald-300", warn: "text-amber-300", bad: "text-rose-300" };

/** "5 дни" / "11 часа" — how much history a check could use. */
function spanText(days: number) {
  if (days >= 1) return `${days.toLocaleString("bg-BG", { maximumFractionDigits: 1 })} ${days === 1 ? "ден" : "дни"}`;
  const hours = Math.max(1, Math.round(days * 24));
  return `${hours} ${hours === 1 ? "час" : "часа"}`;
}

function uptimeText(sec: number) {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  return d > 0 ? `${d} дни ${h} ч` : `${h} ч ${Math.floor((sec % 3600) / 60)} мин`;
}

function timeLabel(t: number, withDay: boolean) {
  const d = new Date(t * 1000);
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return withDay ? `${d.toLocaleDateString("bg-BG", { day: "numeric", month: "short" })} ${hm}` : hm;
}

/**
 * Admin only: /admin/oracle — what the Oracle VM (the whole app: site,
 * databases, services, AI models) uses right now and over time, and whether
 * Oracle could take the free VM back as idle. Data: vmstats on the VM, every
 * minute; /api/admin/oracle checks the caller.
 */
export function AdminOracleDashboard() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/oracle", { cache: "no-store" });
      if (response.status === 403) return setState({ status: "forbidden" });
      if (response.status === 503) return setState({ status: "unavailable" });
      if (!response.ok) return setState({ status: "error" });
      setState({ status: "ok", data: (await response.json()) as OracleVm });
    } catch {
      setState({ status: "error" });
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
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
          emoji="🖥️"
          title="Oracle VM"
          lead="Колко процесор, памет, диск и мрежа използва сървърът, на който работи цялото приложение: сайтът, базите данни, услугите и AI моделите. Данните се мерят всяка минута, страницата се обновява сама."
          help={
            <>
              <p>
                <b>Сървърът</b> е безплатният Oracle VM във Франкфурт: {ORACLE_FREE.ocpus} ядра (Ampere ARM), {ORACLE_FREE.memGb} GB памет и диск {ORACLE_FREE.storageGb} GB — максимумът на безплатния план и по трите (Linux показва диска като ~193 GB, а паметта като ~23,4 GB: част отиват за системата).
              </p>
              <p>
                <b>CPU %</b> = колко от всичките {ORACLE_FREE.ocpus} ядра са заети. При контейнерите числото е от <b>едно</b> ядро: 200% = две цели ядра.
              </p>
              <p>
                <b>Памет „заета“</b> = това, което програмите държат. Кешът на диска не се брои — системата го освобождава веднага щом трябва.
              </p>
              <p>
                <b>Правилото на Oracle:</b> безплатен VM, който 7 дни подред е под 20% и по CPU, и по памет, и по мрежа, се смята за неизползван и Oracle може да си го вземе.
              </p>
              <p>
                <b>Мрежа:</b> безплатни са {size(ORACLE_FREE.egressBytes)} изходящ трафик на месец. Входящият е безплатен без лимит.
              </p>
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
      {state.status === "unavailable" && (
        <div className="mx-auto mt-16 max-w-xl rounded-2xl border border-amber-300/25 bg-amber-500/10 p-6 text-sm text-amber-100">
          <p className="font-semibold">⚠️ Няма връзка с измервателя на VM-а.</p>
          <p className="mt-2 text-amber-100/80">
            Или сайтът в момента се обслужва от резервния Cloudflare Worker (тогава VM-ът не отговаря — провери го), или контейнерът <code>vmstats</code> е спрян. На VM-а: <code>docker compose ps vmstats</code>.
          </p>
        </div>
      )}
      {state.status === "error" && <p className="px-4 py-24 text-center text-foreground/55">😕 Данните не се заредиха. Опитай пак с „Обнови“.</p>}
      {state.status === "ok" && <OracleDashboardView data={state.data} />}
    </div>
  );
}

/** A big "how full" bar: one number, the bar, and two lines under it. */
function UsageBar({ emoji, label, pct, left, right, warn = 70, bad = 90 }: { emoji: string; label: string; pct: number; left: React.ReactNode; right?: React.ReactNode; warn?: number; bad?: number }) {
  const lv = level(pct, warn, bad);
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-foreground/80">
          <span aria-hidden>{emoji}</span> {label}
        </p>
        <p className={`font-display text-3xl font-semibold tabular-nums ${TEXT[lv]}`}>{pctText(pct)}</p>
      </div>
      <div className="mt-3 h-5 overflow-hidden rounded-full bg-white/[0.07]">
        <div className={`h-full rounded-full ${BAR[lv]}`} style={{ width: `${Math.min(100, Math.max(0.5, pct))}%` }} />
      </div>
      <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-foreground/60 tabular-nums">
        <span>{left}</span>
        {right && <span>{right}</span>}
      </div>
    </div>
  );
}

/** One measure of Oracle's idle rule against its 20% line. */
function IdleBar({ label, value, explain }: { label: string; value: number; explain: string }) {
  const t = ORACLE_FREE.idleThresholdPct;
  const busy = value >= t;
  const scale = Math.max(100, value);
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="font-medium text-foreground/90">{label}</span>
        <span className={`font-semibold tabular-nums ${busy ? "text-emerald-300" : "text-amber-300"}`}>
          {pctText(value)} {busy ? "✓ над 20%" : "под 20%"}
        </span>
      </div>
      <div className="relative h-4 overflow-hidden rounded-full bg-white/[0.07]">
        <div className={`h-full rounded-full ${busy ? "bg-emerald-400" : "bg-amber-400"}`} style={{ width: `${Math.max(0.5, (value / scale) * 100)}%` }} />
        <div className="absolute inset-y-0 w-0.5 bg-white/80" style={{ left: `${(t / scale) * 100}%` }} title="Границата на Oracle: 20%" />
      </div>
      <p className="mt-1 text-xs text-foreground/50">{explain}</p>
    </div>
  );
}

function ContainerRow({ c, cores }: { c: VmContainer; cores: number }) {
  const meta = containerLabel(c.name);
  const problem = containerProblem(c);
  const memPct = c.memLimit > 0 ? share(c.mem, c.memLimit) : null;
  return (
    <tr className="border-t border-white/[0.06] align-top">
      <td className="py-2.5 pr-3">
        <p className="font-medium text-foreground">{meta.label}</p>
        <p className="text-xs text-foreground/45">
          {meta.group} · <code>{c.name}</code>
        </p>
      </td>
      <td className="py-2.5 pr-3 text-sm whitespace-nowrap">{problem ? <span className="font-semibold text-rose-300">⚠️ {problem}</span> : <span className="text-foreground/70">{statusText(c.status)}</span>}</td>
      <td className="py-2.5 pr-3 text-right text-sm whitespace-nowrap tabular-nums">
        <span className="font-semibold text-foreground">{pctText(c.cpu)}</span>
        <span className="block text-xs text-foreground/45">{pctText(c.cpu / cores)} от VM-а</span>
      </td>
      <td className="py-2.5 pr-3 text-right text-sm whitespace-nowrap text-foreground/70 tabular-nums">{pctText(c.cpuHour)}</td>
      <td className="py-2.5 text-right text-sm whitespace-nowrap tabular-nums">
        <span className="font-semibold text-foreground">{size(c.mem)}</span>
        {memPct != null ? (
          <span className={`block text-xs ${memPct >= 90 ? "text-rose-300" : memPct >= 75 ? "text-amber-300" : "text-foreground/45"}`}>
            {pctText(memPct)} от лимита {size(c.memLimit)}
          </span>
        ) : (
          <span className="block text-xs text-foreground/45">без лимит</span>
        )}
      </td>
    </tr>
  );
}

/** The page body; exported so it can be rendered with real data in a check. */
export function OracleDashboardView({ data }: { data: OracleVm }) {
  const nowSec = Math.floor(Date.parse(data.at) / 1000);
  const memPct = share(data.mem.used, data.mem.total);
  const diskPct = share(data.disk.used, data.disk.total);
  const month = new Date(data.at).toISOString().slice(0, 7);
  const traffic = data.months[month] ?? { rx: 0, tx: 0 };
  const egressPct = share(traffic.tx, ORACLE_FREE.egressBytes);
  const idle = idleCheck(data.quarter, data.mem.total, nowSec);
  const problems = data.containers.map((c) => ({ c, p: containerProblem(c) })).filter((x) => x.p);
  const buildCache = data.disk.docker?.buildCache ?? 0;
  const running = data.containers.filter((c) => c.state === "running").length;

  const items: { tone: Tone; text: React.ReactNode }[] = [];
  items.push({
    tone: level(data.cpu) === "good" ? "good" : "warn",
    text: (
      <>
        Процесорът е зает на <b>{pctText(data.cpu)}</b> (последната минута). Най-много ядра ползва {containerLabel(data.containers.slice().sort((a, b) => b.cpu - a.cpu)[0]?.name ?? "").label}.
      </>
    ),
  });
  items.push({
    tone: level(memPct) === "bad" ? "bad" : level(memPct) === "warn" ? "warn" : "good",
    text: (
      <>
        Памет: заети <b>{gb(data.mem.used)}</b> от {gb(data.mem.total)} ({pctText(memPct)}).
      </>
    ),
  });
  items.push({
    tone: level(diskPct, 75, 90) === "good" ? "good" : level(diskPct, 75, 90) === "warn" ? "warn" : "bad",
    text: (
      <>
        Диск: заети <b>{gb(data.disk.used)}</b> от {gb(data.disk.total)} ({pctText(diskPct)}), свободни {gb(data.disk.free)}.
      </>
    ),
  });
  if (buildCache >= 10e9)
    items.push({ tone: "warn", text: <>Кешът от Docker build-ове заема <b>{gb(buildCache)}</b>. Може да се изчисти без загуба (`docker builder prune`): следващите build-ове само ще са малко по-бавни.</> });
  items.push(
    idle.atRisk
      ? { tone: "bad", text: <>⚠️ VM-ът изглежда <b>неизползван</b> по правилото на Oracle (всичко под 20% за {spanText(idle.days)}). Oracle може да си го вземе.</> }
      : {
          tone: "good",
          text: (
            <>
              Oracle няма да вземе VM-а като неизползван: над 20% са {idle.above.map((a) => ({ cpu: "процесорът", mem: "паметта", net: "мрежата" })[a]).join(" и ")} (за последните {spanText(idle.days)}).
            </>
          ),
        }
  );
  items.push(
    problems.length
      ? { tone: "bad", text: <>Проблем с {problems.map((x) => `${containerLabel(x.c.name).label} (${x.p})`).join(", ")}.</> }
      : { tone: "good", text: <>Всички {running} контейнера работят.</> }
  );
  for (const c of data.containers.filter((c) => c.memLimit > 0 && c.mem / c.memLimit >= 0.9))
    items.push({
      tone: "warn",
      text: (
        <>
          {containerLabel(c.name).label} е на <b>{pctText(share(c.mem, c.memLimit))}</b> от лимита си памет ({size(c.mem)} от {size(c.memLimit)}). Ако го стигне, Linux освобождава паметта му (бавно) или го спира.
        </>
      ),
    });
  items.push({ tone: level(egressPct) === "good" ? "good" : "warn", text: <>Изходящ трафик този месец: {size(traffic.tx)} от безплатните {size(ORACLE_FREE.egressBytes)} ({pctText(egressPct)}).</> });

  const day = bucket(data.minute, 600);
  const longRange = bucket(data.quarter, 2 * 3600);
  const historyDays = data.quarter.length ? Math.max(0, (nowSec - data.quarter[0].t) / 86400) : 0;

  const groups = new Map<string, VmContainer[]>();
  for (const c of data.containers) {
    const g = containerLabel(c.name).group;
    groups.set(g, [...(groups.get(g) ?? []), c]);
  }
  const groupTotals = [...groups.entries()]
    .map(([name, list]) => ({ name, cpu: list.reduce((s, c) => s + c.cpu, 0), mem: list.reduce((s, c) => s + c.mem, 0) }))
    .sort((a, b) => b.mem - a.mem);

  const diskItems = [
    ...(data.disk.dirs ?? []).map((d) => ({ name: d.label, value: d.bytes })),
    ...(data.disk.docker
      ? [
          { name: "Docker образи (кодът на всички контейнери)", value: data.disk.docker.images },
          { name: "Docker кеш от build-ове", value: data.disk.docker.buildCache },
          { name: "Docker томове", value: data.disk.docker.volumes },
        ]
      : []),
  ].sort((a, b) => b.value - a.value);

  return (
    <div className="mt-6 space-y-8">
      <Summary items={items} />

      <Section n={1} emoji="📏" title="Колко е заето сега" lead="Зелено до 70%, жълто до 90%, червено над това.">
        <div className="grid gap-4 lg:grid-cols-2">
          <UsageBar emoji="⚡" label="Процесор (всички ядра)" pct={data.cpu} left={<>Натоварване (load): {data.load.map((l) => l.toFixed(2)).join(" / ")} за 1 / 5 / 15 мин</>} right={<>{data.cores} ядра</>} />
          <UsageBar emoji="🧠" label="Памет (RAM)" pct={memPct} left={<>Заети {gb(data.mem.used)} от {gb(data.mem.total)}</>} right={<>+ {gb(data.mem.cache)} кеш на диска (освобождава се сам)</>} />
          <UsageBar emoji="💾" label="Диск" pct={diskPct} warn={75} left={<>Заети {gb(data.disk.used)} от {gb(data.disk.total)}</>} right={<>Свободни {gb(data.disk.free)} · диск {ORACLE_FREE.storageGb} GB = максимумът на безплатния план</>} />
          <UsageBar
            emoji="🌐"
            label="Изходящ трафик този месец"
            pct={egressPct}
            left={<>Изпратени {size(traffic.tx)} от безплатните {size(ORACLE_FREE.egressBytes)}</>}
            right={<>Получени {size(traffic.rx)} (безплатно)</>}
          />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <BigStat emoji="📤" label="Мрежа сега" value={rate(data.txBps)} explain={`Изпраща. Получава ${rate(data.rxBps)}. Средно за последната минута.`} />
          <BigStat emoji="⏱️" label="Работи без рестарт" value={uptimeText(data.uptimeSec)} explain="Откакто VM-ът е пуснат за последно." />
          <BigStat emoji="📦" label="Контейнери" value={`${running} / ${data.containers.length}`} explain="Работещи от всички. Списъкът е в т. 5." />
          <BigStat emoji="🔁" label="Swap" value={data.mem.swapTotal ? gb(data.mem.swapUsed) : "няма"} explain="Swap = памет на диска, когато RAM не стига. Без swap: ако паметта свърши, Linux спира процес." />
        </div>
      </Section>

      <Section n={2} emoji="🕐" title="Последните 24 часа" lead="По 10 минути. Задръж мишката върху графиката за точното число.">
        <div className="grid gap-4 xl:grid-cols-3">
          <Panel emoji="⚡" title="Процесор (%)" explain="Средно за 10 минути, от всички ядра.">
            <TrendChart metricLabel="CPU %" points={day.map((p) => ({ label: timeLabel(p.t, false), value: p.cpu, hint: `пик ${pctText(p.cpuMax)}` }))} />
          </Panel>
          <Panel emoji="🧠" title="Памет (%)" explain={`От ${gb(data.mem.total)}.`}>
            <TrendChart metricLabel="RAM %" points={day.map((p) => ({ label: timeLabel(p.t, false), value: share(p.mem, data.mem.total) }))} />
          </Panel>
          <Panel emoji="📤" title="Изходящ трафик (KB/s)" explain="Това, което VM-ът изпраща навън (страници, API отговори, субтитри).">
            <TrendChart metricLabel="KB/s" points={day.map((p) => ({ label: timeLabel(p.t, false), value: p.tx / 1000 }))} />
          </Panel>
        </div>
      </Section>

      <Section
        n={3}
        emoji="📅"
        title="Последните 30 дни"
        lead={historyDays < 29 ? `По 2 часа. Историята се пази от ${new Date(data.quarter[0]?.t ? data.quarter[0].t * 1000 : Date.parse(data.started)).toLocaleDateString("bg-BG")} — графиките ще се пълнят с времето.` : "По 2 часа."}
      >
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel emoji="⚡" title="Процесор (%)" explain="Средно за 2 часа; в подсказката е най-натоварената минута.">
            <TrendChart metricLabel="CPU %" points={longRange.map((p) => ({ label: timeLabel(p.t, true), value: p.cpu, hint: `пик ${pctText(p.cpuMax)}` }))} />
          </Panel>
          <Panel emoji="🧠" title="Памет (%)">
            <TrendChart metricLabel="RAM %" points={longRange.map((p) => ({ label: timeLabel(p.t, true), value: share(p.mem, data.mem.total) }))} />
          </Panel>
        </div>
      </Section>

      <Section n={4} emoji="🛡️" title="Ще ме изгони ли Oracle?" lead="Безплатен VM, който 7 дни е под 20% и по трите мерки, Oracle смята за неизползван и може да го спре. Стига една мярка да е над 20%.">
        <Panel
          emoji={idle.atRisk ? "⚠️" : "✅"}
          title={idle.atRisk ? "Рисков — всичко е под 20%" : "В безопасност"}
          explain={idle.days < ORACLE_FREE.idleDays ? `Има история само за ${spanText(idle.days)} от 7 дни — оценката ще е точна след седмица.` : "Последните 7 дни."}
        >
          <div className="space-y-4">
            <IdleBar label="Процесор (95-и персентил)" value={idle.cpuP95} explain="95% от времето процесорът е бил под това число." />
            <IdleBar label="Памет (средно)" value={idle.memPct} explain="BgGPT държи ~7 GB постоянно — това сам по себе си пази VM-а." />
            <IdleBar label="Мрежа (средно, от 4 Gbps)" value={idle.netPct} explain="Почти винаги близо до 0 — нормално е, важна е поне една мярка над 20%." />
          </div>
        </Panel>
      </Section>

      <Section n={5} emoji="📦" title="Кой какво използва" lead="Всеки контейнер. CPU е от едно ядро (200% = две ядра); под него е делът от целия VM. Подредени по памет.">
        <div className="grid gap-4 xl:grid-cols-3">
          <Panel emoji="🧩" title="По части на приложението" explain="Сбор на контейнерите в групата.">
            <BarList items={groupTotals.map((g) => ({ name: g.name, value: g.mem, hint: `CPU ${pctText(g.cpu)}` }))} total={data.mem.total} format={size} limit={10} />
          </Panel>
          <Panel emoji="📋" title="Всички контейнери" className="xl:col-span-2">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] text-left">
                <thead>
                  <tr className="text-xs tracking-wide text-foreground/50 uppercase">
                    <th className="pb-2 font-medium">Какво е</th>
                    <th className="pb-2 font-medium">Работи</th>
                    <th className="pb-2 text-right font-medium">CPU сега</th>
                    <th className="pb-2 text-right font-medium">CPU за час</th>
                    <th className="pb-2 text-right font-medium">Памет</th>
                  </tr>
                </thead>
                <tbody>
                  {data.containers.map((c) => (
                    <ContainerRow key={c.name} c={c} cores={data.cores} />
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      </Section>

      <Section n={6} emoji="💾" title="Какво има на диска" lead={data.disk.measuredAt ? `Мери се на всеки 30 минути (последно ${new Date(data.disk.measuredAt).toLocaleTimeString("bg-BG", { hour: "2-digit", minute: "2-digit" })}).` : "Първото измерване още тече."}>
        <Panel emoji="🗂️" title="Най-големите неща" explain={`Целият диск е ${gb(data.disk.total)}. Останалото са системата на Ubuntu, логове и други файлове. Дискът е ${ORACLE_FREE.storageGb} GB — целият безплатен лимит на Oracle; повече не може без плащане.`}>
          <BarList items={diskItems} total={data.disk.total} format={size} limit={10} />
        </Panel>
      </Section>

      <p className="text-xs text-foreground/40">
        Данни към {new Date(data.at).toLocaleString("bg-BG")} · измервателят работи от {new Date(data.started).toLocaleString("bg-BG")}
      </p>
    </div>
  );
}
