/**
 * aurora-failover — picks who serves auroraflix.cloud, every minute.
 *
 * DNS for auroraflix.cloud points at the Cloudflare Tunnel (the Node server on
 * the Oracle VM). A Workers route `auroraflix.cloud/*` → lumoflix, when it
 * exists, wins over the DNS origin, so:
 *   route absent  → Oracle serves the site (normal);
 *   route present → the Worker serves it (fallback).
 * This Worker only adds or removes that one route.
 *
 *  - Oracle down: 2 of 3 probes fail → add the route (≈1–2 min to switch).
 *  - Oracle back: all 3 probes pass (≈15 s of health) → remove it. Both sides
 *    serve the same site, so a flap only moves traffic, it breaks nothing.
 *  - MODE "worker" / "oracle" pins one side (VM maintenance, emergencies).
 *
 * Probes go to next.auroraflix.cloud (same tunnel, same container), which has
 * no Worker route, so they always reach the VM.
 */

export type Mode = "auto" | "worker" | "oracle";
export type Action = "add-route" | "remove-route" | "none";

export interface Env {
  CF_API_TOKEN: string;
  ZONE_ID: string;
  ROUTE_PATTERN: string; // auroraflix.cloud/*
  WORKER_SCRIPT: string; // lumoflix
  HEALTH_URLS: string; // comma-separated, e.g. https://next.auroraflix.cloud/healthz
  MODE?: string;
}

export interface ProbeResult {
  ok: boolean;
  detail: string;
}

export function parseMode(value: string | undefined): Mode {
  return value === "worker" || value === "oracle" ? value : "auto";
}

/** What to do, given the probe rounds of this run and whether the route exists. */
export function decide(input: {
  mode: Mode;
  routeExists: boolean;
  rounds: boolean[]; // one entry per probe round: true = every URL answered OK
}): Action {
  const { mode, routeExists, rounds } = input;
  if (mode === "worker") return routeExists ? "none" : "add-route";
  if (mode === "oracle") return routeExists ? "remove-route" : "none";
  const failed = rounds.filter((ok) => !ok).length;
  if (!routeExists) return failed >= 2 ? "add-route" : "none";
  return rounds.length >= 3 && failed === 0 ? "remove-route" : "none";
}

export async function probe(url: string, fetcher: typeof fetch = fetch, timeoutMs = 5000): Promise<ProbeResult> {
  try {
    const response = await fetcher(url, {
      headers: { "User-Agent": "aurora-failover/1", "Cache-Control": "no-cache" },
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "manual",
    });
    await response.body?.cancel();
    return { ok: response.status === 200, detail: `${url} ${response.status}` };
  } catch (error) {
    return { ok: false, detail: `${url} ${(error as Error).name}: ${(error as Error).message}` };
  }
}

export async function probeRound(urls: string[], fetcher: typeof fetch = fetch): Promise<{ ok: boolean; details: string[] }> {
  const results = await Promise.all(urls.map((url) => probe(url, fetcher)));
  return { ok: results.every((r) => r.ok), details: results.map((r) => r.detail) };
}

/** The Cloudflare API calls this Worker needs (zone Workers routes). */
export function routesApi(env: Pick<Env, "CF_API_TOKEN" | "ZONE_ID">, fetcher: typeof fetch = fetch) {
  const base = `https://api.cloudflare.com/client/v4/zones/${env.ZONE_ID}/workers/routes`;
  const call = async (method: string, path = "", body?: unknown) => {
    const response = await fetcher(base + path, {
      method,
      headers: { Authorization: `Bearer ${env.CF_API_TOKEN}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = (await response.json()) as { success: boolean; errors?: unknown; result: unknown };
    if (!json.success) throw new Error(`${method} routes${path}: ${response.status} ${JSON.stringify(json.errors)}`);
    return json.result;
  };
  return {
    async find(pattern: string): Promise<{ id: string; script?: string } | null> {
      const routes = (await call("GET")) as { id: string; pattern: string; script?: string }[];
      return routes.find((r) => r.pattern === pattern) ?? null;
    },
    add: (pattern: string, script: string) => call("POST", "", { pattern, script }),
    remove: (id: string) => call("DELETE", `/${id}`),
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** One cron run. */
export async function run(
  env: Env,
  deps: { fetcher?: typeof fetch; wait?: (ms: number) => Promise<unknown> } = {}
): Promise<{ action: Action; log: string }> {
  const fetcher = deps.fetcher ?? fetch;
  const wait = deps.wait ?? sleep;
  const mode = parseMode(env.MODE);
  const urls = env.HEALTH_URLS.split(",").map((u) => u.trim()).filter(Boolean);
  const api = routesApi(env, fetcher);

  const rounds: boolean[] = [];
  const details: string[] = [];
  if (mode === "auto") {
    for (let i = 0; i < 3; i++) {
      if (i) await wait(5000);
      const round = await probeRound(urls, fetcher);
      rounds.push(round.ok);
      if (!round.ok) details.push(...round.details.filter((d) => !d.endsWith(" 200")));
    }
  }
  const route = await api.find(env.ROUTE_PATTERN);
  const action = decide({ mode, routeExists: Boolean(route), rounds });
  if (action === "add-route") await api.add(env.ROUTE_PATTERN, env.WORKER_SCRIPT);
  if (action === "remove-route" && route) await api.remove(route.id);

  const serving = action === "add-route" ? "worker" : action === "remove-route" ? "oracle" : route ? "worker" : "oracle";
  const log = `[failover] mode=${mode} rounds=${rounds.map((ok) => (ok ? "ok" : "FAIL")).join(",") || "-"} action=${action} serving=${serving}${details.length ? ` problems=${details.join(" | ")}` : ""}`;
  return { action, log };
}
