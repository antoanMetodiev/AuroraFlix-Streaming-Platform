/**
 * The arithmetic behind /admin/cloudflare (lib/cloudflare-usage.ts fetches
 * the numbers): the Workers Paid allowance, the billing month, the forecast
 * and the bill. No imports: the node test runner loads it as it is.
 *
 * Workers Paid (Standard usage model), bought 2026-12-04:
 *   $5 a month; included 10 million requests and 30 million CPU ms;
 *   above that $0.30 per million requests and $0.02 per million CPU ms.
 *   There is no spend cap.
 */
export const PLAN = {
  baseUsd: 5,
  includedRequests: 10_000_000,
  includedCpuMs: 30_000_000,
  usdPerMillionRequests: 0.3,
  usdPerMillionCpuMs: 0.02,
  /** The plan was bought on the 4th; its months run from the 4th. */
  billingDay: 4,
} as const;

export type WorkerDay = { date: string; requests: number; cpuMs: number; errors: number; exceeded: number };

/** The billing month that contains `now` (UTC): [start, end). */
export function billingPeriod(now: Date, billingDay: number = PLAN.billingDay): { start: Date; end: Date } {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const start = now.getUTCDate() >= billingDay ? new Date(Date.UTC(y, m, billingDay)) : new Date(Date.UTC(y, m - 1, billingDay));
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, billingDay));
  return { start, end };
}

/** Cost of one month's usage: the base fee plus whatever goes over the allowance. */
export function monthlyCost(requests: number, cpuMs: number) {
  const extraRequests = Math.max(0, requests - PLAN.includedRequests);
  const extraCpuMs = Math.max(0, cpuMs - PLAN.includedCpuMs);
  const requestsUsd = (extraRequests / 1_000_000) * PLAN.usdPerMillionRequests;
  const cpuUsd = (extraCpuMs / 1_000_000) * PLAN.usdPerMillionCpuMs;
  return { requestsUsd, cpuUsd, totalUsd: PLAN.baseUsd + requestsUsd + cpuUsd };
}

export type MonthSummary = {
  periodStart: string;
  periodEnd: string;
  elapsedDays: number;
  totalDays: number;
  requests: number;
  cpuMs: number;
  exceeded: number;
  /** Straight-line forecast for the whole month, from the average of the last 7 full-ish days. */
  forecastRequests: number;
  forecastCpuMs: number;
  costSoFar: ReturnType<typeof monthlyCost>;
  forecastCost: ReturnType<typeof monthlyCost>;
  avgCpuMsPerRequest: number;
};

/**
 * This month so far and where it is heading. The forecast uses the daily
 * average of up to the last 7 days (days before the plan count too), so a
 * fresh month is not judged by one partial day.
 */
export function summarizeMonth(days: WorkerDay[], now: Date): MonthSummary {
  const { start, end } = billingPeriod(now);
  const startDate = start.toISOString().slice(0, 10);
  const inMonth = days.filter((d) => d.date >= startDate);
  const sum = (list: WorkerDay[], key: keyof Omit<WorkerDay, "date">) => list.reduce((s, d) => s + d[key], 0);
  const requests = sum(inMonth, "requests");
  const cpuMs = sum(inMonth, "cpuMs");

  const dayMs = 86_400_000;
  const totalDays = Math.round((end.getTime() - start.getTime()) / dayMs);
  const elapsedDays = Math.min(totalDays, Math.max((now.getTime() - start.getTime()) / dayMs, 1 / 24));
  const leftDays = Math.max(0, totalDays - elapsedDays);

  // Daily rate: the last 7 calendar days before today (complete days), else today so far.
  const today = now.toISOString().slice(0, 10);
  const recent = days.filter((d) => d.date < today).slice(-7);
  const todaySoFar = days.find((d) => d.date === today);
  const hoursToday = (now.getTime() - Date.parse(`${today}T00:00:00Z`)) / 3_600_000;
  const rate = (key: "requests" | "cpuMs") =>
    recent.length > 0 ? sum(recent, key) / recent.length : todaySoFar && hoursToday > 0 ? (todaySoFar[key] / hoursToday) * 24 : 0;

  const forecastRequests = Math.round(requests + rate("requests") * leftDays);
  const forecastCpuMs = Math.round(cpuMs + rate("cpuMs") * leftDays);
  return {
    periodStart: start.toISOString(),
    periodEnd: end.toISOString(),
    elapsedDays,
    totalDays,
    requests,
    cpuMs,
    exceeded: sum(inMonth, "exceeded"),
    forecastRequests,
    forecastCpuMs,
    costSoFar: monthlyCost(requests, cpuMs),
    forecastCost: monthlyCost(forecastRequests, forecastCpuMs),
    avgCpuMsPerRequest: requests > 0 ? cpuMs / requests : 0,
  };
}
