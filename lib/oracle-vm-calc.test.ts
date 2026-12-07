/**
 * lib/oracle-vm-calc — Oracle's idle rule, chart buckets, container words for /admin/oracle.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ORACLE_FREE, bucket, containerLabel, containerProblem, formatBytes, idleCheck, level, percentile, share, statusText, type VmPoint } from "./oracle-vm-calc.ts";

const GB = 1e9;
const pt = (t: number, cpu: number, mem = 10 * GB, net = 0): VmPoint => ({ t, cpu, cpuMax: cpu, mem, rx: net / 2, tx: net / 2, load: 1 });
const NOW = 1_800_000_000;

describe("percentile", () => {
  it("is the value 95% of the points are at or under", () => {
    const v = Array.from({ length: 100 }, (_, i) => i + 1);
    assert.equal(percentile(v, 95), 95);
    assert.equal(percentile([], 95), 0);
    assert.equal(percentile([7], 95), 7);
  });
});

describe("idleCheck", () => {
  const week = (cpu: (i: number) => number, mem = 10 * GB) => Array.from({ length: 7 * 96 }, (_, i) => pt(NOW - 7 * 86400 + i * 900, cpu(i), mem));

  it("a busy VM (memory 40%, CPU p95 55%) is safe", () => {
    const c = idleCheck(week(() => 55), 25 * GB, NOW);
    assert.equal(c.atRisk, false);
    assert.deepEqual(c.above, ["cpu", "mem"]);
    assert.equal(c.cpuP95, 55);
    assert.equal(c.memPct, 40);
    assert.equal(c.days, 7);
  });

  it("everything under 20% for the week = at risk", () => {
    const c = idleCheck(week(() => 5, 3 * GB), 25 * GB, NOW);
    assert.equal(c.atRisk, true);
    assert.deepEqual(c.above, []);
  });

  it("memory alone above 20% is enough (the rule needs all three low)", () => {
    const c = idleCheck(week(() => 3, 12 * GB), 25 * GB, NOW);
    assert.equal(c.atRisk, false);
    assert.deepEqual(c.above, ["mem"]);
  });

  it("CPU uses the 95th percentile: a few busy moments don't count", () => {
    const c = idleCheck(week((i) => (i % 50 === 0 ? 90 : 4), 2 * GB), 25 * GB, NOW);
    assert.ok(c.cpuP95 < 20, `p95 ${c.cpuP95}`);
    assert.equal(c.atRisk, true);
  });

  it("only the last 7 days count, and a short history says how short", () => {
    const old = Array.from({ length: 96 }, (_, i) => pt(NOW - 20 * 86400 + i * 900, 99));
    const recent = Array.from({ length: 96 }, (_, i) => pt(NOW - 86400 + i * 900, 2, 1 * GB));
    const c = idleCheck([...old, ...recent], 25 * GB, NOW);
    assert.equal(c.days, 1);
    assert.equal(c.cpuP95, 2);
    assert.equal(c.atRisk, true);
  });

  it("network is measured against the 4 Gbps of the shape", () => {
    const c = idleCheck([pt(NOW - 60, 1, 1, ORACLE_FREE.bandwidthBps * 0.3)], 25 * GB, NOW);
    assert.equal(c.netPct, 30);
    assert.deepEqual(c.above, ["net"]);
  });

  it("no history = no verdict", () => {
    assert.equal(idleCheck([], 25 * GB, NOW).atRisk, false);
  });
});

describe("bucket", () => {
  it("averages each slot and keeps the CPU peak", () => {
    const pts = [pt(0, 10), pt(60, 30), pt(600, 50), { ...pt(660, 70), cpuMax: 95 }];
    const b = bucket(pts, 600);
    assert.equal(b.length, 2);
    assert.equal(b[0].t, 0);
    assert.equal(b[0].cpu, 20);
    assert.equal(b[0].cpuMax, 30);
    assert.equal(b[1].cpu, 60);
    assert.equal(b[1].cpuMax, 95);
  });
  it("empty in, empty out", () => assert.deepEqual(bucket([], 600), []));
});

describe("small helpers", () => {
  it("share and level", () => {
    assert.equal(share(1, 3), 33.3);
    assert.equal(share(5, 0), 0);
    assert.equal(level(50), "good");
    assert.equal(level(75), "warn");
    assert.equal(level(95), "bad");
  });

  it("bytes like Linux (powers of 1024)", () => {
    const GiB = 1024 ** 3;
    assert.equal(formatBytes(25_100_000_000), "23,4 GB"); // the VM: MemTotal
    assert.equal(formatBytes(24 * GiB), "24 GB");
    assert.equal(formatBytes(300 * 1024 ** 2), "300 MB");
    assert.equal(formatBytes(ORACLE_FREE.egressBytes), "10 TB");
  });

  it("container words", () => {
    assert.equal(containerLabel("llm").group, "AI");
    assert.equal(containerLabel("new-thing").group, "Друго");
    assert.equal(containerProblem({ state: "running", status: "Up 2 hours (healthy)" }), null);
    assert.equal(containerProblem({ state: "running", status: "Up 2 hours (unhealthy)" }), "нездрав (unhealthy)");
    assert.equal(containerProblem({ state: "exited", status: "Exited (1) 3 minutes ago" }), "спрян");
    assert.equal(containerProblem({ state: "restarting", status: "Restarting (1) 5 seconds ago" }), "restarting");
  });

  it("status in Bulgarian", () => {
    assert.equal(statusText("Up 2 hours (healthy)"), "от 2 часа ✓");
    assert.equal(statusText("Up About an hour"), "от около 1 час");
    assert.equal(statusText("Up 24 hours"), "от 24 часа");
    assert.equal(statusText("Exited (0) 1 day ago"), "Exited (0) 1 day ago");
  });
});
