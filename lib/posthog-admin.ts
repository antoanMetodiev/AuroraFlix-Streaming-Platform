import "server-only";

/**
 * /admin/analytics: reads the site's PostHog data (EU Cloud, project 379814)
 * on the server and boils it down to what the page shows. Needs
 * POSTHOG_PERSONAL_API_KEY (a personal API key with the query:read scope),
 * set as a Worker secret — never sent to the browser.
 *
 * The admin's own visits are left out: every session that opened an /admin
 * page is dropped from every number.
 */

const HOST = "https://eu.posthog.com";
const PROJECT_ID = "379814";
const ZONE = "Europe/Sofia";

export const ANALYTICS_RANGES = [1, 7, 30, 90] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

export class AnalyticsConfigError extends Error {}

type Row = unknown[];

async function hogql(query: string, key: string): Promise<Row[]> {
  const response = await fetch(`${HOST}/api/projects/${PROJECT_ID}/query/`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: { kind: "HogQLQuery", query }, name: "auroraflix-admin" }),
  });
  if (response.status === 401 || response.status === 403) throw new AnalyticsConfigError(`PostHog refused the key (${response.status})`);
  if (!response.ok) throw new Error(`PostHog query failed: ${response.status} ${(await response.text()).slice(0, 300)}`);
  const json = (await response.json()) as { results?: Row[] };
  return json.results ?? [];
}

/** PostHog allows only a few concurrent queries per project, so at most 3 at a time. */
async function runAll<T extends Record<string, string>>(queries: T, key: string): Promise<{ [K in keyof T]: Row[] }> {
  const entries = Object.entries(queries);
  const out: Record<string, Row[]> = {};
  let next = 0;
  async function worker() {
    while (next < entries.length) {
      const [name, sql] = entries[next++];
      out[name] = await hogql(sql, key);
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return out as { [K in keyof T]: Row[] };
}

// ---------------------------------------------------------------- queries

export function queries(days: number) {
  const window = `timestamp > now() - interval ${days} day`;
  const notAdmin = (w: string) =>
    `\`$session_id\` not in (select \`$session_id\` from events where ${w} and event = '$pageview' and properties.$pathname like '/admin%' and \`$session_id\` is not null)`;
  const prevWindow = `timestamp > now() - interval ${days * 2} day and timestamp <= now() - interval ${days} day`;
  const base = `${window} and ${notAdmin(window)}`;
  return {
    sessions: `select \`$session_id\` as sid, min(timestamp) as start, max(timestamp) as end,
        countIf(event = '$pageview') as pv, countIf(event = 'play_started') as plays,
        countIf(event = 'watched_10_min') as w10, countIf(event = 'watched_30_min') as w30, countIf(event = 'search_submitted') as searches,
        argMinIf(properties.$referring_domain, timestamp, event = '$pageview') as ref,
        argMinIf(properties.utm_source, timestamp, event = '$pageview') as utm,
        argMinIf(properties.$pathname, timestamp, event = '$pageview') as entry,
        any(properties.$device_type) as device, any(properties.$browser) as browser, any(properties.$os) as os,
        any(properties.$geoip_country_name) as country, any(properties.$geoip_city_name) as city,
        max(event = '$pageview' and match(properties.$pathname, '^/(movies|series)/[^/]+$') and not match(properties.$pathname, '^/(movies|series)/(search|bg-audio)$')) as title_page,
        argMinIf(properties.title, timestamp, event = 'play_started') as first_play,
        any(distinct_id) as visitor,
        argMaxIf(properties.$pathname, timestamp, event = '$pageview') as exit_path,
        argMaxIf(properties.title, timestamp, event = '$pageview') as exit_title,
        countIf(event = 'watched_60_min') as w60,
        any(properties.$browser_language) as language
      from events where ${base} and \`$session_id\` is not null
      group by sid having pv > 0 order by start desc limit 20000`,
    previous: `select uniq(\`$session_id\`), countIf(event = '$pageview'), countIf(event = 'play_started'), countIf(event = 'watched_10_min'), countIf(event = 'search_submitted')
      from events where ${prevWindow} and ${notAdmin(`timestamp > now() - interval ${days * 2} day`)}`,
    plays: `select event, toString(properties.player) as player, properties.title as title, properties.kind as kind,
        toString(properties.tmdb_id) as tmdb, toString(properties.bg_audio) as bg, toString(properties.from) as f, toString(properties.to) as t, count() as c
      from events where ${base} and event in ('play_started', 'watched_10_min', 'watched_30_min', 'watched_60_min', 'player_switched', 'player_auto_switched')
      group by event, player, title, kind, tmdb, bg, f, t order by c desc limit 5000`,
    searches: `select lower(trim(toString(properties.query))) as query, toString(properties.type) as type, \`$session_id\` as sid, event, timestamp
      from events where ${base} and event in ('search_submitted', 'search_suggestion_clicked') order by timestamp desc limit 5000`,
    pages: `select properties.$pathname as path, countIf(event = '$pageview') as views, uniqIf(\`$session_id\`, event = '$pageview') as sessions,
        avgIf(toFloat(properties.$prev_pageview_max_scroll_percentage), event = '$pageleave') as scroll,
        avgIf(toFloat(properties.$prev_pageview_duration), event = '$pageleave') as dur,
        anyIf(properties.title, event = '$pageview') as title
      from events where ${base} and event in ('$pageview', '$pageleave') and not match(properties.$pathname, '^/admin')
      group by path order by views desc limit 3000`,
    frustration: `select event, properties.$pathname as path, coalesce(nullIf(elements_chain_texts[1], ''), toString(properties.$el_text), '') as el, count() as c, max(timestamp) as last
      from events where ${base} and event in ('$rageclick', '$dead_click', '$dead_swipe') and not match(properties.$pathname, '^/admin')
      group by event, path, el order by c desc limit 200`,
    vitals: `select multiIf(properties.$pathname = '/', 'Начало', match(properties.$pathname, '^/(movies|series)/search'), 'Търсене',
          match(properties.$pathname, '^/movies/bg-audio'), 'Филми с БГ аудио', match(properties.$pathname, '^/series/bg-audio'), 'Сериали с БГ аудио',
          match(properties.$pathname, '^/movies/.+'), 'Страница на филм', match(properties.$pathname, '^/series/.+'), 'Страница на сериал',
          properties.$pathname = '/movies', 'Каталог филми', properties.$pathname = '/series', 'Каталог сериали', match(properties.$pathname, '^/actor'), 'Актьор', 'Други') as page,
        count() as n, quantile(0.75)(toFloat(properties.$web_vitals_LCP_value)) as lcp, quantile(0.75)(toFloat(properties.$web_vitals_FCP_value)) as fcp,
        quantile(0.75)(toFloat(properties.$web_vitals_INP_value)) as inp, quantile(0.75)(toFloat(properties.$web_vitals_CLS_value)) as cls
      from events where ${window} and event = '$web_vitals' and not match(properties.$pathname, '^/admin') group by page order by n desc`,
    notable: `select event, timestamp, \`$session_id\` as sid, properties.$pathname as path, toString(properties.message) as message, toString(properties.ok) as ok,
        toString(properties.status) as status, toString(properties.type) as type, toString(properties.genre) as genre, toString(properties.sort) as sort,
        toString(properties.year) as year, toString(properties.bg_audio) as bg, toString(properties.from) as f, toString(properties.to) as t
      from events where ${base} and event in ('assistant_message_sent', 'title_requested', 'subtitles_requested', 'filters_applied', 'comment_posted', 'friend_request_sent', 'language_changed')
      order by timestamp desc limit 1000`,
    feed: `select event, timestamp, \`$session_id\` as sid, properties.$pathname as path, properties.title as title, toString(properties.player) as player,
        toString(properties.query) as query, properties.$device_type as device
      from events where timestamp > now() - interval 2 day and ${notAdmin("timestamp > now() - interval 2 day")}
        and event in ('$pageview', 'play_started', 'watched_10_min', 'watched_30_min', 'watched_60_min', 'search_submitted', 'player_switched', 'assistant_message_sent', 'title_requested', 'subtitles_requested', '$rageclick')
        and not match(properties.$pathname, '^/admin')
      order by timestamp desc limit 150`,
    clicks: `select coalesce(nullIf(trim(elements_chain_texts[1]), ''), trim(toString(properties.$el_text)), '') as text, properties.$pathname as path, count() as c
      from events where ${base} and event = '$autocapture' and properties.$event_type = 'click' and not match(properties.$pathname, '^/admin')
      group by text, path order by c desc limit 500`,
    replays: `select session_id from session_replay_events where start_time > now() - interval ${days} day group by session_id limit 5000`,
  };
}

// ---------------------------------------------------------------- helpers

export const PLAYER_NAMES: Record<string, string> = {
  "1": "VidSrc",
  "2": "VidFast",
  "3": "CineSrc",
  "4": "VidLink",
  "5": "EmbedMaster",
  "6": "VidSpark",
  "7": "ZenoPlay (БГ)",
  "8": "filmi2k (БГ)",
};
const playerName = (id: unknown) => PLAYER_NAMES[String(id)] ?? (id == null || id === "" ? "—" : `Плейър ${id}`);

const str = (value: unknown) => (value == null ? "" : String(value));
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : Number(value) || 0);
const truthy = (value: unknown) => value === true || value === 1 || value === "true" || value === "1";

function decode(path: string) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/** "Fallout (2024) — гледай онлайн | AuroraFlix" → "Fallout (2024)". */
const cleanTitle = (title: string) =>
  title
    .replace(/\s+—\s+.*$/, "")
    .replace(/\s*\|\s*AuroraFlix.*$/i, "")
    .trim();

/** "/movies/Last%20Christmas-549053" → "Филм · Last Christmas"; the page title wins when there is one. */
export function pageLabel(path: string, title = "") {
  if (!path) return "—";
  const p = decode(path);
  const named = cleanTitle(title);
  if (named && /^\/(movies|series)\/(?!search|bg-audio)[^/]+$/.test(p)) return `${p.startsWith("/movies") ? "Филм" : "Сериал"} · ${named}`;
  if (p === "/") return "Начало";
  const fixed: Record<string, string> = {
    "/movies": "Каталог филми",
    "/series": "Каталог сериали",
    "/movies/bg-audio": "Филми с БГ аудио",
    "/series/bg-audio": "Сериали с БГ аудио",
    "/watchlist": "Запазени",
    "/playlists": "Плейлисти",
    "/friends": "Приятели",
    "/sign-in": "Вход",
    "/sign-up": "Регистрация",
    "/assistant": "AI асистент",
    "/requests": "Поръчки",
    "/profile": "Профил",
    "/dmca": "DMCA",
  };
  if (fixed[p]) return fixed[p];
  let m = p.match(/^\/(movies|series)\/search\/(.+)$/);
  if (m) return `Търсене · „${m[2]}“`;
  m = p.match(/^\/movies\/(.+?)(?:-\d+)?$/);
  if (m) return `Филм · ${m[1]}`;
  m = p.match(/^\/series\/(\d+)$/);
  if (m) return `Сериал #${m[1]}`;
  m = p.match(/^\/series\/(.+)$/);
  if (m) return `Сериал · ${m[1]}`;
  m = p.match(/^\/actors?\/(.+)$/);
  if (m) return `Актьор · ${m[1]}`;
  return p;
}

function pageGroup(path: string) {
  const p = decode(path);
  if (p === "/") return "Начало";
  if (/^\/(movies|series)\/search/.test(p)) return "Търсене";
  if (p === "/movies/bg-audio") return "Филми с БГ аудио";
  if (p === "/series/bg-audio") return "Сериали с БГ аудио";
  if (p === "/movies") return "Каталог филми";
  if (p === "/series") return "Каталог сериали";
  if (/^\/movies\/.+/.test(p)) return "Страница на филм";
  if (/^\/series\/.+/.test(p)) return "Страница на сериал";
  if (/^\/actors?\//.test(p)) return "Актьор";
  return pageLabel(p);
}

function sourceName(ref: string, utm: string) {
  const r = (utm || ref || "").toLowerCase();
  if (!r || r === "$direct") return "Директно";
  if (r.includes("chatgpt") || r.includes("openai")) return "ChatGPT";
  if (r.includes("google")) return "Google";
  if (r.includes("bing")) return "Bing";
  if (r.includes("facebook") || r === "fb") return "Facebook";
  if (r.includes("instagram")) return "Instagram";
  if (r.includes("tiktok")) return "TikTok";
  if (r.includes("youtube")) return "YouTube";
  if (r.includes("reddit")) return "Reddit";
  if (r.includes("perplexity")) return "Perplexity";
  if (r.includes("yandex")) return "Yandex";
  if (r.includes("duckduckgo")) return "DuckDuckGo";
  if (r.includes("auroraflix")) return "Вътрешен";
  return r.replace(/^www\./, "");
}

const LANGUAGES: Record<string, string> = { bg: "Български", en: "Английски", de: "Немски", ru: "Руски", es: "Испански", fr: "Френски", it: "Италиански", tr: "Турски", el: "Гръцки", ro: "Румънски", mk: "Македонски", sr: "Сръбски", uk: "Украински", pl: "Полски", nl: "Нидерландски" };
const languageName = (code: string) => (code ? (LANGUAGES[code.slice(0, 2).toLowerCase()] ?? code) : "");

const DEVICE: Record<string, string> = { Mobile: "Телефон", Desktop: "Компютър", Tablet: "Таблет", Console: "Конзола", Wearable: "Часовник" };

function count<T>(items: T[], key: (item: T) => string, limit = 12) {
  const map = new Map<string, number>();
  for (const item of items) {
    const k = key(item) || "Неизвестно";
    map.set(k, (map.get(k) ?? 0) + 1);
  }
  return [...map.entries()]
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

const sofiaParts = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
function sofia(ts: number) {
  const parts = Object.fromEntries(sofiaParts.formatToParts(new Date(ts)).map((p) => [p.type, p.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) % 24 };
}

const median = (values: number[]) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

// ---------------------------------------------------------------- shape

export type Bar = { name: string; value: number };

export type AnalyticsData = {
  days: number;
  generatedAt: string;
  totals: { sessions: number; visitors: number; pageviews: number; plays: number; watched10: number; searches: number; avgDuration: number; medianDuration: number; bounceRate: number; pagesPerSession: number; playRate: number };
  previous: { sessions: number; pageviews: number; plays: number; watched10: number; searches: number };
  live: { now: number; lastHour: number };
  series: { key: string; label: string; sessions: number; pageviews: number; plays: number }[];
  hours: number[];
  funnel: { sessions: number; titlePage: number; play: number; watched10: number; watched30: number };
  players: { id: string; name: string; plays: number; watched10: number; watched30: number; bgAudio: number }[];
  switches: { from: string; to: string; count: number; auto: number }[];
  titles: { title: string; kind: "movie" | "tv"; tmdbId: string; plays: number; watched10: number; watched30: number; bgAudio: number }[];
  searches: { top: { query: string; type: string; count: number; withPlay: number }[]; missing: { query: string; count: number; last: string }[] };
  sources: Bar[];
  landing: Bar[];
  devices: Bar[];
  browsers: Bar[];
  os: Bar[];
  countries: Bar[];
  pages: { name: string; views: number; sessions: number; scroll: number | null; seconds: number | null }[];
  topPages: { name: string; path: string; views: number; scroll: number | null }[];
  frustration: { kind: string; page: string; path: string; element: string; count: number; last: string }[];
  vitals: { page: string; samples: number; lcp: number | null; fcp: number | null; inp: number | null; cls: number | null }[];
  assistant: { at: string; message: string }[];
  requests: { at: string; what: string; page: string; ok: boolean | null }[];
  filters: Bar[];
  otherActions: Bar[];
  sessions: { id: string; start: string; seconds: number; pages: number; plays: number; watched10: number; device: string; browser: string; os: string; source: string; entry: string; firstPlay: string; country: string; replay: boolean }[];
  feed: { at: string; sid: string; kind: string; text: string; path: string; device: string }[];
  replays: number;
  exits: Bar[];
  languages: Bar[];
  watchTime: Bar[];
  mix: { movies: number; series: number; bgAudio: number; plays: number };
  clicks: { text: string; page: string; count: number }[];
  liveNow: { id: string; page: string; device: string; source: string; minutes: number }[];
};

// ---------------------------------------------------------------- build

const cache = new Map<number, { at: number; data: AnalyticsData }>();
const CACHE_MS = 60_000;

export async function getAnalytics(days: AnalyticsRange, fresh = false): Promise<AnalyticsData> {
  const key = process.env.POSTHOG_PERSONAL_API_KEY;
  if (!key) throw new AnalyticsConfigError("POSTHOG_PERSONAL_API_KEY is not set");
  const hit = cache.get(days);
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.data;

  const r = await runAll(queries(days), key);
  const data = build(days, r);
  cache.set(days, { at: Date.now(), data });
  return data;
}

export function build(days: number, r: Record<keyof ReturnType<typeof queries>, Row[]>): AnalyticsData {
  const now = Date.now();
  const replayIds = new Set(r.replays.map((row) => str(row[0])));

  // ---- sessions
  const sessions = r.sessions.map((row) => {
    const [sid, start, end, pv, plays, w10, w30, searches, ref, utm, entry, device, browser, os, country, city, titlePage, firstPlay, visitor, exitPath, exitTitle, w60, language] = row;
    const startMs = Date.parse(str(start));
    const endMs = Date.parse(str(end));
    return {
      id: str(sid),
      startMs,
      endMs,
      seconds: Math.max(0, Math.round((endMs - startMs) / 1000)),
      pv: num(pv),
      plays: num(plays),
      w10: num(w10),
      w30: num(w30),
      searches: num(searches),
      source: sourceName(str(ref), str(utm)),
      entry: str(entry),
      device: DEVICE[str(device)] ?? str(device),
      browser: str(browser),
      os: str(os),
      country: str(country),
      city: str(city),
      titlePage: truthy(titlePage),
      firstPlay: str(firstPlay),
      visitor: str(visitor),
      exitPath: str(exitPath),
      exitTitle: str(exitTitle),
      w60: num(w60),
      language: str(language),
    };
  });
  const playedSessions = new Set(sessions.filter((s) => s.plays > 0).map((s) => s.id));

  const durations = sessions.map((s) => s.seconds);
  const totals = {
    sessions: sessions.length,
    visitors: new Set(sessions.map((s) => s.visitor)).size,
    pageviews: sessions.reduce((a, s) => a + s.pv, 0),
    plays: sessions.reduce((a, s) => a + s.plays, 0),
    watched10: sessions.reduce((a, s) => a + s.w10, 0),
    searches: sessions.reduce((a, s) => a + s.searches, 0),
    avgDuration: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0,
    medianDuration: Math.round(median(durations)),
    bounceRate: sessions.length ? sessions.filter((s) => s.pv === 1 && s.plays === 0).length / sessions.length : 0,
    pagesPerSession: sessions.length ? sessions.reduce((a, s) => a + s.pv, 0) / sessions.length : 0,
    playRate: sessions.length ? playedSessions.size / sessions.length : 0,
  };
  const p = r.previous[0] ?? [];
  const previous = { sessions: num(p[0]), pageviews: num(p[1]), plays: num(p[2]), watched10: num(p[3]), searches: num(p[4]) };

  // ---- time series (hourly for 1 day, else daily), Sofia time
  const hourly = days === 1;
  const buckets = new Map<string, { key: string; label: string; sessions: number; pageviews: number; plays: number }>();
  const stepMs = hourly ? 3_600_000 : 86_400_000;
  const count_ = hourly ? 24 : days;
  for (let i = count_ - 1; i >= 0; i--) {
    const t = now - i * stepMs;
    const { day, hour } = sofia(t);
    const key = hourly ? `${day} ${hour}` : day;
    const [, mm, dd] = day.split("-");
    buckets.set(key, { key, label: hourly ? `${String(hour).padStart(2, "0")}:00` : `${Number(dd)}.${mm}`, sessions: 0, pageviews: 0, plays: 0 });
  }
  const hours = Array.from({ length: 24 }, () => 0);
  for (const s of sessions) {
    const { day, hour } = sofia(s.startMs);
    hours[hour]++;
    const bucket = buckets.get(hourly ? `${day} ${hour}` : day);
    if (bucket) {
      bucket.sessions++;
      bucket.pageviews += s.pv;
      bucket.plays += s.plays;
    }
  }

  // ---- funnel (per session)
  const funnel = {
    sessions: sessions.length,
    titlePage: sessions.filter((s) => s.titlePage).length,
    play: sessions.filter((s) => s.titlePage && s.plays > 0).length,
    watched10: sessions.filter((s) => s.titlePage && s.plays > 0 && s.w10 > 0).length,
    watched30: sessions.filter((s) => s.titlePage && s.plays > 0 && s.w30 > 0).length,
  };

  // ---- players, switches, titles
  const players = new Map<string, AnalyticsData["players"][number]>();
  const switches = new Map<string, AnalyticsData["switches"][number]>();
  const titles = new Map<string, AnalyticsData["titles"][number]>();
  for (const [event, player, title, kind, tmdb, bg, f, t, c] of r.plays) {
    const n = num(c);
    const ev = str(event);
    if (ev === "player_switched" || ev === "player_auto_switched") {
      const from = playerName(f);
      const to = playerName(t);
      const k = `${from}→${to}`;
      const row = switches.get(k) ?? { from, to, count: 0, auto: 0 };
      row.count += n;
      if (ev === "player_auto_switched") row.auto += n;
      switches.set(k, row);
      continue;
    }
    const pid = str(player);
    const pl = players.get(pid) ?? { id: pid, name: playerName(pid), plays: 0, watched10: 0, watched30: 0, bgAudio: 0 };
    const tkey = `${str(kind)}:${str(tmdb) || str(title)}`;
    const tl = titles.get(tkey) ?? { title: str(title) || "—", kind: (str(kind) === "tv" ? "tv" : "movie") as "movie" | "tv", tmdbId: str(tmdb), plays: 0, watched10: 0, watched30: 0, bgAudio: 0 };
    if (ev === "play_started") {
      pl.plays += n;
      tl.plays += n;
      if (truthy(bg)) {
        pl.bgAudio += n;
        tl.bgAudio += n;
      }
    } else if (ev === "watched_10_min") {
      pl.watched10 += n;
      tl.watched10 += n;
    } else if (ev === "watched_30_min") {
      pl.watched30 += n;
      tl.watched30 += n;
    }
    players.set(pid, pl);
    titles.set(tkey, tl);
  }

  // ---- searches
  const searchRows = r.searches.map(([query, type, sid, event, timestamp]) => ({ query: str(query), type: str(type), sid: str(sid), event: str(event), at: str(timestamp) }));
  const top = new Map<string, { query: string; type: string; count: number; withPlay: number }>();
  const missing = new Map<string, { query: string; count: number; last: string }>();
  for (const s of searchRows) {
    if (!s.query) continue;
    const t = top.get(s.query) ?? { query: s.query, type: s.type === "series" || s.type === "tv" ? "сериали" : s.type === "movies" || s.type === "movie" ? "филми" : s.type, count: 0, withPlay: 0 };
    t.count++;
    const played = playedSessions.has(s.sid);
    if (played) t.withPlay++;
    top.set(s.query, t);
    if (!played && s.event === "search_submitted") {
      const m = missing.get(s.query) ?? { query: s.query, count: 0, last: s.at };
      m.count++;
      if (s.at > m.last) m.last = s.at;
      missing.set(s.query, m);
    }
  }

  // ---- pages
  const groups = new Map<string, { name: string; views: number; sessions: number; scrollSum: number; scrollN: number; durSum: number; durN: number }>();
  const topPages: AnalyticsData["topPages"] = [];
  for (const [path, views, sess, scroll, dur, title] of r.pages) {
    const g = pageGroup(str(path));
    const row = groups.get(g) ?? { name: g, views: 0, sessions: 0, scrollSum: 0, scrollN: 0, durSum: 0, durN: 0 };
    const v = num(views);
    row.views += v;
    row.sessions += num(sess);
    if (scroll != null) {
      row.scrollSum += num(scroll) * v;
      row.scrollN += v;
    }
    if (dur != null) {
      row.durSum += num(dur) * v;
      row.durN += v;
    }
    groups.set(g, row);
    if (v > 0 && topPages.length < 25) topPages.push({ name: pageLabel(str(path), str(title)), path: decode(str(path)), views: v, scroll: scroll == null ? null : num(scroll) });
  }

  // ---- notable events
  const assistant: AnalyticsData["assistant"] = [];
  const requests: AnalyticsData["requests"] = [];
  const filters = new Map<string, number>();
  const other = new Map<string, number>();
  const OTHER: Record<string, string> = { comment_posted: "Коментари", friend_request_sent: "Покани за приятелство", language_changed: "Смяна на езика" };
  for (const [event, at, , path, message, ok, status, type, genre, sort, year, bg] of r.notable) {
    const ev = str(event);
    if (ev === "assistant_message_sent") assistant.push({ at: str(at), message: str(message) });
    else if (ev === "title_requested" || ev === "subtitles_requested")
      requests.push({ at: str(at), what: ev === "title_requested" ? "Заглавие" : "Субтитри", page: pageLabel(str(path)), ok: ok != null && ok !== "" ? truthy(ok) : status ? str(status) === "ok" || str(status) === "created" : null });
    else if (ev === "filters_applied") {
      const parts = [str(type) === "series" ? "Сериали" : "Филми", genre && str(genre) !== "null" ? str(genre) : "", year && str(year) !== "null" ? str(year) : "", sort && str(sort) !== "null" ? `подредба: ${sort}` : "", truthy(bg) ? "БГ аудио" : ""].filter(Boolean);
      const k = parts.join(" · ");
      filters.set(k, (filters.get(k) ?? 0) + 1);
    } else if (OTHER[ev]) other.set(OTHER[ev], (other.get(OTHER[ev]) ?? 0) + 1);
  }

  // ---- feed
  const feed = r.feed.map(([event, at, sid, path, title, player, query, device]) => {
    const ev = str(event);
    const t = cleanTitle(str(title));
    const text =
      ev === "$pageview"
        ? `отвори ${pageLabel(str(path), str(title))}`
        : ev === "play_started"
          ? `пусна „${t}“ (${playerName(player)})`
          : ev.startsWith("watched_")
            ? `гледа „${t}“ ${ev.replace("watched_", "").replace("_min", "")}+ мин`
            : ev === "search_submitted"
              ? `търси „${str(query)}“`
              : ev === "player_switched"
                ? "смени плейъра"
                : ev === "assistant_message_sent"
                  ? "пита AI асистента"
                  : ev === "title_requested"
                    ? "поръча заглавие"
                    : ev === "subtitles_requested"
                      ? "поръча субтитри"
                      : ev === "$rageclick"
                        ? "ядосано кликане"
                        : ev;
    const kind = ev === "$pageview" ? "view" : ev === "play_started" || ev.startsWith("watched_") ? "play" : ev === "search_submitted" ? "search" : ev === "$rageclick" ? "problem" : "action";
    return { at: str(at), sid: str(sid), kind, text, path: decode(str(path)), device: DEVICE[str(device)] ?? str(device) };
  });

  return {
    days,
    generatedAt: new Date(now).toISOString(),
    totals,
    previous,
    live: {
      now: sessions.filter((s) => now - s.endMs < 5 * 60_000).length,
      lastHour: sessions.filter((s) => now - s.endMs < 60 * 60_000).length,
    },
    series: [...buckets.values()],
    hours,
    funnel,
    players: [...players.values()].filter((p) => p.plays > 0 || p.watched10 > 0).sort((a, b) => b.plays - a.plays),
    switches: [...switches.values()].sort((a, b) => b.count - a.count).slice(0, 20),
    titles: [...titles.values()].sort((a, b) => b.plays - a.plays || b.watched10 - a.watched10).slice(0, 30),
    searches: {
      top: [...top.values()].sort((a, b) => b.count - a.count).slice(0, 30),
      missing: [...missing.values()].sort((a, b) => b.count - a.count).slice(0, 30),
    },
    sources: count(sessions, (s) => s.source),
    landing: count(sessions, (s) => pageGroup(s.entry)),
    devices: count(sessions, (s) => s.device),
    browsers: count(sessions, (s) => s.browser),
    os: count(sessions, (s) => s.os),
    countries: count(sessions, (s) => (s.country ? (s.city ? `${s.country} · ${s.city}` : s.country) : "")),
    pages: [...groups.values()]
      .map((g) => ({ name: g.name, views: g.views, sessions: g.sessions, scroll: g.scrollN ? g.scrollSum / g.scrollN : null, seconds: g.durN ? g.durSum / g.durN : null }))
      .sort((a, b) => b.views - a.views)
      .slice(0, 15),
    topPages,
    frustration: r.frustration.map(([event, path, el, c, last]) => ({
      kind: str(event) === "$rageclick" ? "Ядосан клик" : str(event) === "$dead_click" ? "Клик без ефект" : "Swipe без ефект",
      page: pageLabel(str(path)),
      path: decode(str(path)),
      element: str(el),
      count: num(c),
      last: str(last),
    })),
    vitals: r.vitals.map(([page, n, lcp, fcp, inp, cls]) => ({
      page: str(page),
      samples: num(n),
      lcp: lcp == null ? null : num(lcp),
      fcp: fcp == null ? null : num(fcp),
      inp: inp == null ? null : num(inp),
      cls: cls == null ? null : num(cls),
    })),
    assistant: assistant.slice(0, 100),
    requests: requests.slice(0, 100),
    filters: [...filters.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 15),
    otherActions: [...other.entries()].map(([name, value]) => ({ name, value })),
    sessions: sessions.slice(0, 80).map((s) => ({
      id: s.id,
      start: new Date(s.startMs).toISOString(),
      seconds: s.seconds,
      pages: s.pv,
      plays: s.plays,
      watched10: s.w10,
      device: s.device,
      browser: s.browser,
      os: s.os,
      source: s.source,
      entry: pageLabel(s.entry),
      firstPlay: s.firstPlay,
      country: s.country,
      replay: replayIds.has(s.id),
    })),
    feed,
    replays: replayIds.size,
    exits: count(sessions, (s) => pageGroup(s.exitPath)),
    languages: count(sessions, (s) => languageName(s.language)),
    watchTime: [
      { name: "Само разглеждаха, не пуснаха нищо", value: sessions.filter((s) => s.plays === 0).length },
      { name: "Пуснаха, но под 10 минути", value: sessions.filter((s) => s.plays > 0 && s.w10 === 0).length },
      { name: "Гледаха 10 – 30 минути", value: sessions.filter((s) => s.w10 > 0 && s.w30 === 0).length },
      { name: "Гледаха 30 – 60 минути", value: sessions.filter((s) => s.w30 > 0 && s.w60 === 0).length },
      { name: "Гледаха над 1 час", value: sessions.filter((s) => s.w60 > 0).length },
    ],
    mix: (() => {
      let movies = 0;
      let series = 0;
      let bgAudio = 0;
      for (const title of titles.values()) {
        if (title.kind === "tv") series += title.plays;
        else movies += title.plays;
        bgAudio += title.bgAudio;
      }
      return { movies, series, bgAudio, plays: movies + series };
    })(),
    clicks: (() => {
      const map = new Map<string, { text: string; page: string; count: number }>();
      for (const [text, path, c] of r.clicks) {
        const label = str(text).replace(/s+/g, " ").trim().slice(0, 60);
        if (!label) continue;
        const page = pageGroup(str(path));
        const k = `${label}|${page}`;
        const row = map.get(k) ?? { text: label, page, count: 0 };
        row.count += num(c);
        map.set(k, row);
      }
      return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 25);
    })(),
    liveNow: sessions
      .filter((s) => now - s.endMs < 5 * 60_000)
      .map((s) => ({ id: s.id, page: pageLabel(s.exitPath, s.exitTitle), device: s.device, source: s.source, minutes: Math.max(1, Math.round((now - s.startMs) / 60_000)) })),
  };
}
