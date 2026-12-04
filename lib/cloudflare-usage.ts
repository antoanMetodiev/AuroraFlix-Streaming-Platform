/**
 * /admin/cloudflare: what the site uses at Cloudflare, against the Workers
 * Paid allowance — read on the server from the GraphQL Analytics API and
 * boiled down for the page (the arithmetic is in cloudflare-usage-calc.ts).
 *
 * Needs CF_ANALYTICS_TOKEN: an API token with only "Account Analytics: Read"
 * (account) and "Zone Analytics: Read" (zone auroraflix.cloud), set as a
 * Worker secret — never sent to the browser.
 */
import { summarizeMonth, PLAN, type MonthSummary, type WorkerDay } from "./cloudflare-usage-calc.ts";

export const CF_ACCOUNT_ID = "ea4a7f019ec57082d0c5b68f0bd55181";
export const CF_ZONE_ID = "00ba517a650034fe7b740a079abe1163";
export const WORKER_NAME = "lumoflix";
// The GraphQL API refuses ranges wider than 32 days.
const HISTORY_DAYS = 31;
const CACHE_MS = 5 * 60_000;

export class CloudflareConfigError extends Error {}

export type ZoneDay = { date: string; requests: number; cachedRequests: number; bytes: number; cachedBytes: number; threats: number; pageViews: number; uniques: number };
export type StatusCount = { status: string; requests: number };
export type HourPoint = { hour: string; requests: number; cpuMs: number; p50: number; p99: number };

export type CloudflareUsage = {
  plan: typeof PLAN;
  month: MonthSummary;
  days: WorkerDay[];
  hours: HourPoint[];
  statuses: StatusCount[];
  zoneDays: ZoneDay[];
  fetchedAt: string;
};

type GqlRow<S, D> = { sum: S; dimensions: D; quantiles?: { cpuTimeP50: number; cpuTimeP99: number } };

const QUERY = `query($acc:String!,$zone:String!,$from:Time!,$to:Time!,$hourFrom:Time!,$fromDate:Date!,$toDate:Date!,$script:String!){viewer{
  accounts(filter:{accountTag:$acc}){
    days: workersInvocationsAdaptive(limit:2000,filter:{scriptName:$script,datetime_geq:$from,datetime_leq:$to}){sum{requests errors cpuTimeUs}dimensions{date status}}
    hours: workersInvocationsAdaptive(limit:100,filter:{scriptName:$script,datetime_geq:$hourFrom,datetime_leq:$to},orderBy:[datetimeHour_ASC]){sum{requests cpuTimeUs}quantiles{cpuTimeP50 cpuTimeP99}dimensions{datetimeHour}}
  }
  zones(filter:{zoneTag:$zone}){
    z: httpRequests1dGroups(limit:40,filter:{date_geq:$fromDate,date_leq:$toDate},orderBy:[date_ASC]){sum{requests cachedRequests bytes cachedBytes threats pageViews}uniq{uniques}dimensions{date}}
  }
}}`;

type Raw = {
  viewer: {
    accounts: {
      days: GqlRow<{ requests: number; errors: number; cpuTimeUs: number }, { date: string; status: string }>[];
      hours: GqlRow<{ requests: number; cpuTimeUs: number }, { datetimeHour: string }>[];
    }[];
    zones: { z: { sum: Omit<ZoneDay, "date" | "uniques">; uniq: { uniques: number }; dimensions: { date: string } }[] }[];
  };
};

/** Folds the GraphQL rows into what the page draws. Exported for tests. */
export function build(raw: Raw, now: Date): CloudflareUsage {
  const account = raw.viewer.accounts[0] ?? { days: [], hours: [] };
  const byDay = new Map<string, WorkerDay>();
  const byStatus = new Map<string, number>();
  for (const row of account.days) {
    const d = byDay.get(row.dimensions.date) ?? { date: row.dimensions.date, requests: 0, cpuMs: 0, errors: 0, exceeded: 0 };
    d.requests += row.sum.requests;
    d.cpuMs += row.sum.cpuTimeUs / 1000;
    d.errors += row.sum.errors;
    if (row.dimensions.status === "exceededResources") d.exceeded += row.sum.requests;
    byDay.set(d.date, d);
    byStatus.set(row.dimensions.status, (byStatus.get(row.dimensions.status) ?? 0) + row.sum.requests);
  }
  const days = [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)).map((d) => ({ ...d, cpuMs: Math.round(d.cpuMs) }));

  const hourMap = new Map<string, HourPoint>();
  for (const row of account.hours) {
    const h = hourMap.get(row.dimensions.datetimeHour) ?? { hour: row.dimensions.datetimeHour, requests: 0, cpuMs: 0, p50: 0, p99: 0 };
    h.requests += row.sum.requests;
    h.cpuMs += row.sum.cpuTimeUs / 1000;
    h.p50 = Math.max(h.p50, (row.quantiles?.cpuTimeP50 ?? 0) / 1000);
    h.p99 = Math.max(h.p99, (row.quantiles?.cpuTimeP99 ?? 0) / 1000);
    hourMap.set(h.hour, h);
  }

  const zone = raw.viewer.zones[0]?.z ?? [];
  return {
    plan: PLAN,
    month: summarizeMonth(days, now),
    days,
    hours: [...hourMap.values()].sort((a, b) => a.hour.localeCompare(b.hour)),
    statuses: [...byStatus].map(([status, requests]) => ({ status, requests })).sort((a, b) => b.requests - a.requests),
    zoneDays: zone.map((z) => ({ date: z.dimensions.date, ...z.sum, uniques: z.uniq.uniques })),
    fetchedAt: now.toISOString(),
  };
}

let cached: { at: number; data: CloudflareUsage } | null = null;

export async function getCloudflareUsage(fresh = false, fetchImpl: typeof fetch = fetch): Promise<CloudflareUsage> {
  const token = process.env.CF_ANALYTICS_TOKEN;
  if (!token) throw new CloudflareConfigError("CF_ANALYTICS_TOKEN is not set");
  if (!fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.data;

  const now = new Date();
  const from = new Date(now.getTime() - HISTORY_DAYS * 86_400_000);
  const response = await fetchImpl("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      query: QUERY,
      variables: {
        acc: CF_ACCOUNT_ID,
        zone: CF_ZONE_ID,
        script: WORKER_NAME,
        from: from.toISOString(),
        to: now.toISOString(),
        hourFrom: new Date(now.getTime() - 48 * 3_600_000).toISOString(),
        fromDate: from.toISOString().slice(0, 10),
        toDate: now.toISOString().slice(0, 10),
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await response.json().catch(() => null)) as { data?: Raw; errors?: { message: string }[] } | null;
  if (!response.ok || !body?.data || body.errors?.length) {
    throw new Error(`cloudflare graphql ${response.status}: ${body?.errors?.map((e) => e.message).join("; ") ?? "no data"}`);
  }
  const data = build(body.data, now);
  cached = { at: Date.now(), data };
  return data;
}
