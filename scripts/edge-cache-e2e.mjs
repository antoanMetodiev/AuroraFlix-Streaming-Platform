#!/usr/bin/env node
/**
 * Live end-to-end check of the edge cache + instant purge, against the real
 * site (no secrets needed — it uses only public routes):
 *
 *   1. a series' details and its search suggestions are read twice:
 *      the first answer must be MISS (or HIT from earlier), the second HIT;
 *   2. "Check for new episodes" is pressed for it, exactly as a visitor
 *      would (the series service deletes and re-adds the series);
 *   3. the details are polled until the cache answers MISS again — that is
 *      the database trigger -> lumo-series-svc -> /api/internal/purge-cache
 *      -> Cloudflare chain working — and the series is back (never "null");
 *   4. read once more: HIT again (the fresh copy is cached for everyone).
 *
 *   node scripts/edge-cache-e2e.mjs <seriesTmdbId> [site]
 *
 * X-Edge-Cache comes from app/api/backend: HIT / MISS / BYPASS.
 */
const [tmdbId, site = "https://auroraflix.cloud"] = process.argv.slice(2);
if (!/^\d+$/.test(tmdbId ?? "")) {
  console.error("usage: node scripts/edge-cache-e2e.mjs <seriesTmdbId> [site]");
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (ok, what) => {
  console.log(`${ok ? "✅" : "❌"} ${what}`);
  if (!ok) failed = true;
};

async function read(path) {
  const started = Date.now();
  const response = await fetch(`${site}/api/backend/${path}`, { headers: { "Cache-Control": "no-cache" } });
  const text = await response.text();
  return { status: response.status, cache: response.headers.get("x-edge-cache"), body: text ? JSON.parse(text) : null, ms: Date.now() - started };
}

const detailsPath = `get-series-details?id=${tmdbId}`;

// 1. warm and confirm the cache
const first = await read(detailsPath);
check(first.status === 200 && first.body, `details load (${first.cache}, ${first.ms} ms)`);
if (!first.body) process.exit(1);
const { id, title } = first.body;
console.log(`   series: "${title}" (id ${id})`);
const second = await read(detailsPath);
check(second.cache === "HIT", `second read comes from the edge cache (${second.cache}, ${second.ms} ms vs ${first.ms} ms)`);

const searchPath = `search-series-matching-results/${encodeURIComponent(title.slice(0, 6))}?limit=10&offset=0`;
await read(searchPath);
const searchHit = await read(searchPath);
check(searchHit.cache === "HIT", `search suggestions cached (${searchHit.cache})`);

// 2. the visitor presses "Check for new episodes"
const pressed = Date.now();
const response = await fetch(`${site}/api/backend/check-for-new-episodes`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ id, title }),
});
check(response.ok, `"Check for new episodes" accepted (HTTP ${response.status})`);

// 3. wait for the purge to arrive (database trigger -> service -> Cloudflare)
let purgedAfter = null;
let back = null;
let sawNull = false;
for (let i = 0; i < 60 && back === null; i++) {
  await sleep(3000);
  const now = await read(detailsPath);
  if (now.cache !== "HIT" && purgedAfter === null) purgedAfter = Date.now() - pressed;
  if (now.cache !== "HIT" && !now.body) sawNull = true; // the re-add gap: must not be cached
  if (purgedAfter !== null && now.body) back = now;
  process.stdout.write(`   ${Math.round((Date.now() - pressed) / 1000)}s: ${now.cache} ${now.body ? "series present" : "series missing (being re-added)"}\n`);
}
check(purgedAfter !== null, `cache purged by itself after the change (${purgedAfter === null ? "never" : `${Math.round(purgedAfter / 1000)} s`})`);
check(back !== null, `series is back with fresh data`);
if (sawNull) {
  const again = await read(detailsPath);
  check(again.cache !== "HIT" || again.body, `the "missing" moment was not cached`);
}

// 4. fresh copy is cached for everyone again
const after = await read(detailsPath);
const afterHit = after.cache === "HIT" ? after : await read(detailsPath);
check(afterHit.cache === "HIT" && afterHit.body, `fresh copy cached again (${afterHit.cache})`);
const searchAfter = await read(searchPath);
check(searchAfter.cache !== "HIT" || Date.now() - pressed > 5 * 60_000, `search suggestions were purged too (${searchAfter.cache})`);

console.log(failed ? "\nFAILED" : "\nALL GOOD");
process.exit(failed ? 1 : 0);
