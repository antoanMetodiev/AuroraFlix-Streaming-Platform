/**
 * lib/cloudflare-usage-calc — billing month, cost and forecast for /admin/cloudflare.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PLAN, billingPeriod, monthlyCost, summarizeMonth, type WorkerDay } from "./cloudflare-usage-calc.ts";

const day = (date: string, requests: number, cpuMs: number, exceeded = 0): WorkerDay => ({ date, requests, cpuMs, errors: exceeded, exceeded });

describe("billingPeriod", () => {
  it("runs from the 4th to the 4th", () => {
    const p = billingPeriod(new Date("2026-12-10T12:00:00Z"));
    assert.equal(p.start.toISOString(), "2026-12-04T00:00:00.000Z");
    assert.equal(p.end.toISOString(), "2027-01-04T00:00:00.000Z");
  });
  it("before the 4th belongs to the previous month, across the new year", () => {
    const p = billingPeriod(new Date("2027-01-02T08:00:00Z"));
    assert.equal(p.start.toISOString(), "2026-12-04T00:00:00.000Z");
    assert.equal(p.end.toISOString(), "2027-01-04T00:00:00.000Z");
  });
});

describe("monthlyCost", () => {
  it("is the base fee inside the allowance", () => {
    assert.deepEqual(monthlyCost(PLAN.includedRequests, PLAN.includedCpuMs), { requestsUsd: 0, cpuUsd: 0, totalUsd: 5 });
  });
  it("charges only what goes over", () => {
    const c = monthlyCost(12_000_000, 130_000_000);
    assert.ok(Math.abs(c.requestsUsd - 0.6) < 1e-9);
    assert.ok(Math.abs(c.cpuUsd - 2) < 1e-9);
    assert.ok(Math.abs(c.totalUsd - 7.6) < 1e-9);
  });
});

describe("summarizeMonth", () => {
  const days = [
    day("2026-11-30", 50_000, 3_000_000),
    day("2026-12-01", 50_000, 3_000_000),
    day("2026-12-02", 50_000, 3_000_000),
    day("2026-12-03", 50_000, 3_000_000, 2000),
    day("2026-12-04", 60_000, 4_000_000, 10),
    day("2026-12-05", 40_000, 2_000_000),
  ];

  it("counts only this billing month and forecasts from the recent daily average", () => {
    const s = summarizeMonth(days, new Date("2026-12-05T12:00:00Z"));
    assert.equal(s.requests, 100_000);
    assert.equal(s.cpuMs, 6_000_000);
    assert.equal(s.exceeded, 10);
    assert.equal(s.totalDays, 31);
    // rate = avg of the 5 complete days before today = 52 000 req, 3.2M ms a day; 29.5 days left
    assert.equal(s.forecastRequests, Math.round(100_000 + 52_000 * 29.5));
    assert.equal(s.forecastCpuMs, Math.round(6_000_000 + 3_200_000 * 29.5));
    // 100.4M ms forecast − 30M included = 70.4M × $0.02/M
    assert.ok(Math.abs(s.forecastCost.cpuUsd - 1.408) < 1e-9);
    assert.equal(s.forecastCost.requestsUsd, 0);
    assert.equal(s.avgCpuMsPerRequest, 60);
  });

  it("has nothing to forecast from with no data", () => {
    const s = summarizeMonth([], new Date("2026-12-05T12:00:00Z"));
    assert.equal(s.requests, 0);
    assert.equal(s.forecastRequests, 0);
    assert.equal(s.forecastCost.totalUsd, 5);
  });
});
