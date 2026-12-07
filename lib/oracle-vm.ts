/**
 * /admin/oracle: what the Oracle VM uses, from the vmstats container on the
 * VM (tools/oracle/vmstats, a reading every minute). Only the site's Node
 * copy on the VM can reach it (VM_STATS_URL on the compose network); the
 * Cloudflare Worker fallback has no way in and reports "unavailable".
 */
import type { VmPoint } from "./oracle-vm-calc.ts";

export class OracleUnavailableError extends Error {}

export type VmContainer = {
  name: string;
  state: string;
  status: string;
  /** % of ONE core, last minute / last hour average. */
  cpu: number;
  cpuHour: number;
  mem: number;
  memHour: number;
  /** 0 = no limit. */
  memLimit: number;
};

export type OracleVm = {
  at: string;
  started: string;
  cores: number;
  uptimeSec: number;
  /** % of all cores, last minute. */
  cpu: number;
  load: [number, number, number];
  mem: { total: number; available: number; used: number; cache: number; swapTotal: number; swapUsed: number };
  disk: {
    total: number;
    used: number;
    free: number;
    dirs: { name: string; label: string; bytes: number }[] | null;
    docker?: { images: number; containers: number; volumes: number; buildCache: number };
    measuredAt?: string;
  };
  rxBps: number;
  txBps: number;
  months: Record<string, { rx: number; tx: number }>;
  containers: VmContainer[];
  minute: VmPoint[];
  quarter: VmPoint[];
};

export async function getOracleVm(): Promise<OracleVm> {
  const base = process.env.VM_STATS_URL;
  if (!base) throw new OracleUnavailableError("VM_STATS_URL is not set (the Worker fallback is serving)");
  let response: Response;
  try {
    response = await fetch(`${base.replace(/\/$/, "")}/stats`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  } catch (error) {
    throw new OracleUnavailableError(`vmstats unreachable: ${(error as Error).message}`);
  }
  if (!response.ok) throw new OracleUnavailableError(`vmstats: HTTP ${response.status}`);
  return (await response.json()) as OracleVm;
}
