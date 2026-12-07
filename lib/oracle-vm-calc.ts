/**
 * /admin/oracle: the arithmetic behind the page, pure so it has tests —
 * Oracle's "idle VM" rule, the Always Free limits, chart buckets, and what
 * each container is in plain words.
 */

/** One moment of the whole VM (vmstats Point). */
export type VmPoint = { t: number; cpu: number; cpuMax: number; mem: number; rx: number; tx: number; load: number };

/** Oracle Cloud Always Free, what this VM has (Ampere A1, Frankfurt). */
export const ORACLE_FREE = {
  ocpus: 4,
  memGb: 24,
  /** Block storage free in total (boot + other volumes). */
  storageGb: 200,
  /** Outbound data free per month. */
  egressBytes: 10 * 1024 ** 4,
  /** A1 shapes get 1 Gbps per OCPU. */
  bandwidthBps: (4 * 1e9) / 8,
  /** Oracle reclaims an Always Free VM idle for 7 days: all three under 20%. */
  idleThresholdPct: 20,
  idleDays: 7,
} as const;

export type IdleCheck = {
  /** How many days of history the check could use (≤ 7). */
  days: number;
  cpuP95: number;
  memPct: number;
  netPct: number;
  /** true = every measure under 20%: Oracle may take the VM back. */
  atRisk: boolean;
  /** Which measures keep the VM "busy" (≥ 20%). */
  above: ("cpu" | "mem" | "net")[];
};

export function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank))];
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Oracle's rule for reclaiming an idle Always Free VM, over the last 7 days:
 * CPU 95th percentile < 20%, network < 20%, memory < 20% (all three).
 * Uses the 15-minute points.
 */
export function idleCheck(quarter: VmPoint[], memTotal: number, nowSec: number): IdleCheck {
  const from = nowSec - ORACLE_FREE.idleDays * 86400;
  const pts = quarter.filter((p) => p.t >= from);
  if (!pts.length) return { days: 0, cpuP95: 0, memPct: 0, netPct: 0, atRisk: false, above: [] };
  const days = Math.min(ORACLE_FREE.idleDays, round1((nowSec - pts[0].t) / 86400));
  const cpuP95 = round1(percentile(pts.map((p) => p.cpu), 95));
  const memPct = memTotal > 0 ? round1((pts.reduce((s, p) => s + p.mem, 0) / pts.length / memTotal) * 100) : 0;
  const avgBps = pts.reduce((s, p) => s + p.rx + p.tx, 0) / pts.length;
  const netPct = Math.round((avgBps / ORACLE_FREE.bandwidthBps) * 100 * 1000) / 1000;
  const t = ORACLE_FREE.idleThresholdPct;
  const above = ([["cpu", cpuP95], ["mem", memPct], ["net", netPct]] as const).filter(([, v]) => v >= t).map(([k]) => k);
  return { days, cpuP95, memPct, netPct, atRisk: above.length === 0, above: [...above] };
}

/**
 * Fewer, wider points for a chart: the average of every `bucketSec`
 * (CPU peak kept as the highest minute).
 */
export function bucket(points: VmPoint[], bucketSec: number): VmPoint[] {
  const out: VmPoint[] = [];
  let group: VmPoint[] = [];
  const flush = () => {
    if (!group.length) return;
    const n = group.length;
    out.push({
      t: Math.floor(group[0].t / bucketSec) * bucketSec,
      cpu: group.reduce((s, p) => s + p.cpu, 0) / n,
      cpuMax: Math.max(...group.map((p) => p.cpuMax ?? p.cpu)),
      mem: group.reduce((s, p) => s + p.mem, 0) / n,
      rx: group.reduce((s, p) => s + p.rx, 0) / n,
      tx: group.reduce((s, p) => s + p.tx, 0) / n,
      load: group.reduce((s, p) => s + p.load, 0) / n,
    });
    group = [];
  };
  for (const p of points) {
    if (group.length && Math.floor(group[0].t / bucketSec) !== Math.floor(p.t / bucketSec)) flush();
    group.push(p);
  }
  flush();
  return out;
}

const KIB = 1024;

/**
 * Bytes the way Linux shows them (free, df, htop): powers of 1024, so the
 * VM's 24 GB reads "23,4 GB", not "25,1 GB".
 */
export function formatBytes(n: number): string {
  const units = ["MB", "GB", "TB"];
  let v = n / KIB ** 2;
  let i = 0;
  while (v >= KIB && i < units.length - 1) {
    v /= KIB;
    i++;
  }
  const digits = i === 0 ? 0 : i === 1 ? 1 : 2;
  return `${v.toLocaleString("bg-BG", { maximumFractionDigits: digits })} ${units[i]}`;
}

/** Share of a whole, in % with one decimal (0 when the whole is 0). */
export const share = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

export type Level = "good" | "warn" | "bad";

/** Green under 70%, amber to 90%, red above. */
export function level(pct: number, warn = 70, bad = 90): Level {
  return pct >= bad ? "bad" : pct >= warn ? "warn" : "good";
}

/** What each container is, in words, and which part of the app it belongs to. */
export const CONTAINERS: Record<string, { label: string; group: string }> = {
  web: { label: "Сайтът (Next.js)", group: "Сайт" },
  cloudflared: { label: "Тунел към Cloudflare", group: "Мрежа" },
  gateway: { label: "API gateway", group: "API услуги" },
  movies: { label: "Филми (каталог)", group: "API услуги" },
  series: { label: "Сериали (каталог)", group: "API услуги" },
  user: { label: "Потребители, списъци, приятели", group: "API услуги" },
  generator: { label: "Поръчка на филм", group: "API услуги" },
  "generator-actors": { label: "Филми по актьор", group: "API услуги" },
  "taker-movies": { label: "Субтитри за филми (файлове)", group: "Субтитри" },
  "taker-series": { label: "Субтитри за сериали (файлове)", group: "Субтитри" },
  "cloud-movies": { label: "Субтитри за филми (търсене + превод)", group: "Субтитри" },
  "cloud-series": { label: "Субтитри за сериали (търсене + превод)", group: "Субтитри" },
  postgres: { label: "Базите данни (Postgres)", group: "Бази данни" },
  pgsync: { label: "Копие към Aiven (pgsync)", group: "Бази данни" },
  llm: { label: "BgGPT (AI преводач)", group: "AI" },
  "mt-engine": { label: "Opus + проверки (AI преводач)", group: "AI" },
  embed: { label: "Търсене по описание (bge-m3)", group: "AI" },
  "texts-movies": { label: "Описания и актьори — филми", group: "AI" },
  "texts-series": { label: "Описания и актьори — сериали", group: "AI" },
  vmstats: { label: "Тази страница (vmstats)", group: "Мрежа" },
};

export function containerLabel(name: string) {
  return CONTAINERS[name] ?? { label: name, group: "Друго" };
}

/** "Up 2 hours (healthy)" -> problems worth a line in the summary. */
export function containerProblem(c: { state: string; status: string }): string | null {
  if (c.state !== "running") return c.state === "exited" ? "спрян" : c.state;
  if (/unhealthy/i.test(c.status)) return "нездрав (unhealthy)";
  if (/restarting/i.test(c.status)) return "рестартира се";
  return null;
}

/** "Up 2 hours (healthy)" -> "работи от 2 часа ✓" for the table. */
export function statusText(status: string): string {
  const healthy = /\(healthy\)/i.test(status);
  const up = status.match(/^Up (.+?)(?: \(.*\))?$/i)?.[1];
  if (!up) return status;
  const words: Record<string, string> = {
    second: "секунда", seconds: "секунди", minute: "минута", minutes: "минути", hour: "час", hours: "часа", day: "ден", days: "дни", week: "седмица", weeks: "седмици", month: "месец", months: "месеца",
  };
  const bg = up
    .replace(/^About an? /i, "около 1 ")
    .replace(/^Less than a second/i, "под секунда")
    .replace(/\b(seconds?|minutes?|hours?|days?|weeks?|months?)\b/gi, (w) => words[w.toLowerCase()] ?? w);
  return `от ${bg}${healthy ? " ✓" : ""}`;
}
