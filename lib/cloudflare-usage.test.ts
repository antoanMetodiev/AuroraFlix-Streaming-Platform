/**
 * lib/cloudflare-usage — folding the GraphQL answer and calling the API.
 */
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { CloudflareConfigError, build, getCloudflareUsage } from "./cloudflare-usage.ts";

const raw = {
  viewer: {
    accounts: [
      {
        days: [
          { sum: { requests: 1000, errors: 0, cpuTimeUs: 30_000_000 }, dimensions: { date: "2026-12-04", status: "success" } },
          { sum: { requests: 20, errors: 20, cpuTimeUs: 1_000_000 }, dimensions: { date: "2026-12-04", status: "exceededResources" } },
          { sum: { requests: 500, errors: 0, cpuTimeUs: 10_000_000 }, dimensions: { date: "2026-12-03", status: "success" } },
        ],
        hours: [
          { sum: { requests: 10, cpuTimeUs: 500_000 }, quantiles: { cpuTimeP50: 20_000, cpuTimeP99: 600_000 }, dimensions: { datetimeHour: "2026-12-04T10:00:00Z" } },
          { sum: { requests: 5, cpuTimeUs: 100_000 }, quantiles: { cpuTimeP50: 30_000, cpuTimeP99: 400_000 }, dimensions: { datetimeHour: "2026-12-04T10:00:00Z" } },
        ],
      },
    ],
    zones: [{ z: [{ sum: { requests: 9, cachedRequests: 3, bytes: 100, cachedBytes: 10, threats: 1, pageViews: 4 }, uniq: { uniques: 2 }, dimensions: { date: "2026-12-04" } }] }],
  },
};

describe("build", () => {
  const usage = build(raw, new Date("2026-12-04T12:00:00Z"));

  it("adds the statuses of a day together, sorted by date, CPU in ms", () => {
    assert.deepEqual(usage.days, [
      { date: "2026-12-03", requests: 500, cpuMs: 10_000, errors: 0, exceeded: 0 },
      { date: "2026-12-04", requests: 1020, cpuMs: 31_000, errors: 20, exceeded: 20 },
    ]);
    assert.equal(usage.month.requests, 1020); // the billing month starts on the 4th
  });

  it("merges hours and keeps the worst percentiles", () => {
    assert.deepEqual(usage.hours, [{ hour: "2026-12-04T10:00:00Z", requests: 15, cpuMs: 600, p50: 30, p99: 600 }]);
  });

  it("counts statuses and zone days", () => {
    assert.deepEqual(usage.statuses[0], { status: "success", requests: 1500 });
    assert.equal(usage.zoneDays[0].uniques, 2);
    assert.equal(usage.zoneDays[0].cachedRequests, 3);
  });
});

describe("getCloudflareUsage", () => {
  afterEach(() => delete process.env.CF_ANALYTICS_TOKEN);

  it("needs the token", async () => {
    await assert.rejects(getCloudflareUsage(true), CloudflareConfigError);
  });

  it("sends the token and the worker name, and reports GraphQL errors", async () => {
    process.env.CF_ANALYTICS_TOKEN = "test-token";
    let seen: RequestInit | undefined;
    const ok = (async (_url: string, init: RequestInit) => {
      seen = init;
      return Response.json({ data: raw });
    }) as unknown as typeof fetch;
    const usage = await getCloudflareUsage(true, ok);
    assert.equal(usage.days.length, 2);
    assert.equal((seen?.headers as Record<string, string>).Authorization, "Bearer test-token");
    assert.equal(JSON.parse(String(seen?.body)).variables.script, "lumoflix");

    const bad = (async () => Response.json({ data: null, errors: [{ message: "not authorized" }] })) as unknown as typeof fetch;
    await assert.rejects(getCloudflareUsage(true, bad), /not authorized/);
  });
});
