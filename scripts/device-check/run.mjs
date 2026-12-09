#!/usr/bin/env node
// Device check: opens the live site in real Safari on iPhone/iPad simulators
// and on macOS, takes screenshots and runs a few layout checks.
// Runs on GitHub's macOS runners (.github/workflows/device-check.yml).
// No npm deps: talks to `xcrun simctl` and to safaridriver over plain HTTP.
//
//   node scripts/device-check/run.mjs [--out dir] [--only ios|mac]
//
// Output: <out>/*.png, <out>/report.json, <out>/summary.md

import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";

const BASE = process.env.DEVICE_CHECK_BASE_URL || "https://auroraflix.cloud";
const args = process.argv.slice(2);
const OUT = args.includes("--out") ? args[args.indexOf("--out") + 1] : "device-check-out";
const ONLY = args.includes("--only") ? args[args.indexOf("--only") + 1] : "all";

// Pages to look at. The Venom page is the own-copy (Blomp) movie.
export const PAGES = [
  { id: "home", path: "/" },
  { id: "movies", path: "/movies" },
  { id: "series", path: "/series" },
  { id: "details", path: "/movies/335983" },
  { id: "week", path: "/week" },
];

// iOS devices we want, newest first. Missing ones (no runtime on the runner) are skipped.
export const IOS_DEVICES = [
  "iPhone 17 Pro Max",
  "iPhone 16 Pro Max",
  "iPhone 15 Pro Max",
  "iPhone SE (3rd generation)",
];

// MacBook viewports for desktop Safari (CSS px).
export const MAC_SIZES = [
  { id: "macbook-air-13", width: 1440, height: 900 },
  { id: "macbook-pro-16", width: 1728, height: 1117 },
  // Phone width in desktop Safari (same WebKit): the only place we can click
  // and measure, since safaridriver can't drive the iOS simulators here.
  { id: "safari-phone-width-440", width: 440, height: 956 },
];

// Header search: opens it; then the panel must be on screen, wide enough, and
// its Movies/Series buttons must stay inside it (broke for signed-out phones
// 2026-12-09: the blurred header island squeezed the fixed panel).
export const SEARCH_OPEN_JS = `
const btn = [...document.querySelectorAll("header button[aria-expanded]")].find(b => /search|търс/i.test(b.getAttribute("aria-label") || "") && b.offsetParent !== null);
if (!btn) return { problems: ["no visible search button"] };
btn.click();
return { clicked: true };
`;
export const SEARCH_AFTER_JS = `
const problems = [];
const vw = window.innerWidth, vh = window.innerHeight;
const input = [...document.querySelectorAll("input")].find(i => { const r = i.getBoundingClientRect(); return r.width > 0 && r.top < vh / 2; });
if (!input) return { problems: ["search input not visible"] };
let panel = input.parentElement;
while (panel && !/rounded-\\[1\\.75rem\\]/.test(panel.className || "")) panel = panel.parentElement;
if (!panel) return { problems: ["search panel not found"] };
const p = panel.getBoundingClientRect();
if (p.left < -2 || p.right > vw + 2 || p.top < -2) problems.push("search panel off screen (" + [p.left, p.top, p.right, p.bottom].map(Math.round).join(",") + ")");
const minWidth = vw < 640 ? vw * 0.8 : 300;
if (p.width < minWidth) problems.push("search panel only " + Math.round(p.width) + "px wide (screen " + vw + ")");
for (const b of panel.querySelectorAll("button, input")) {
  const r = b.getBoundingClientRect();
  if (r.width === 0) continue;
  if (r.left < p.left - 2 || r.right > p.right + 2) problems.push("'" + (b.textContent || b.placeholder || "").trim().slice(0, 20) + "' sticks out of the search panel");
}
return { problems };
`;

const report = { base: BASE, startedAt: new Date().toISOString(), runs: [] };
mkdirSync(OUT, { recursive: true });

function sh(cmd, argv, opts = {}) {
  return execFileSync(cmd, argv, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 120_000, ...opts });
}

function slug(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

// ---------- layout checks, run inside the page ----------
// Returns a list of problems (strings). Kept small and generic on purpose.
export const LAYOUT_CHECK_JS = `
const problems = [];
const vw = window.innerWidth, vh = window.innerHeight;
const doc = document.documentElement;
if (doc.scrollWidth > vw + 2) problems.push("horizontal overflow: page is " + doc.scrollWidth + "px wide, screen " + vw + "px");
const header = document.querySelector("header");
if (!header) problems.push("no <header>");
else {
  const r = header.getBoundingClientRect();
  if (r.top < -2 || r.top > 40) problems.push("header top at " + Math.round(r.top) + "px");
  if (r.height > 140) problems.push("header is " + Math.round(r.height) + "px tall");
  if (r.right > vw + 2 || r.left < -2) problems.push("header sticks out sideways (" + Math.round(r.left) + ".." + Math.round(r.right) + ")");
}
const tab = document.querySelector('nav[aria-label="Primary"]');
if (tab && getComputedStyle(tab).display !== "none") {
  const r = tab.getBoundingClientRect();
  if (r.bottom > vh + 2 || r.top < vh * 0.5) problems.push("bottom tab bar at " + Math.round(r.top) + ".." + Math.round(r.bottom) + " (screen " + vh + ")");
  if (r.right > vw + 2 || r.left < -2) problems.push("tab bar sticks out sideways");
  const items = [...tab.querySelectorAll("a")];
  for (let i = 1; i < items.length; i++) {
    const a = items[i - 1].getBoundingClientRect(), b = items[i].getBoundingClientRect();
    if (Math.abs(a.top - b.top) > 4) { problems.push("tab bar items wrap onto 2 rows"); break; }
  }
}
// Text spilling out of header buttons/links.
if (header) for (const el of header.querySelectorAll("a,button")) {
  // Icon buttons carry visually hidden (sr-only) text that "overflows" on purpose: skip them.
  const visibleText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) ||
    [...el.querySelectorAll("span,p,div")].some((s) => s.textContent.trim() && !/sr-only/.test(s.className) && s.getBoundingClientRect().width > 1);
  if (visibleText && el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow === "visible" && el.clientWidth > 0) {
    problems.push("text overflows in header: " + (el.getAttribute("aria-label") || el.textContent.trim()).slice(0, 40));
  }
}
return { problems, vw, vh, dpr: window.devicePixelRatio, ua: navigator.userAgent };
`;

// Opens the mobile menu and checks the panel is on screen.
export const MENU_CHECK_JS = `
const btn = [...document.querySelectorAll("header button[aria-expanded]")].find(b => /menu|менюто/i.test(b.getAttribute("aria-label") || "") && b.offsetParent !== null);
if (!btn) return { problems: [], skipped: "no visible menu button" };
btn.click();
return { clicked: true };
`;
export const MENU_AFTER_JS = `
const problems = [];
const vw = window.innerWidth, vh = window.innerHeight;
const btn = [...document.querySelectorAll("header button[aria-expanded]")].find(b => /menu|менюто/i.test(b.getAttribute("aria-label") || ""));
if (!btn || btn.getAttribute("aria-expanded") !== "true") problems.push("menu did not open");
const panel = [...document.querySelectorAll("header div")].find(d => d.className.includes("origin-top-right"));
if (!panel) problems.push("menu panel not found");
else {
  const r = panel.getBoundingClientRect();
  if (r.width < 10 || r.height < 10) problems.push("menu panel is empty (" + Math.round(r.width) + "x" + Math.round(r.height) + ")");
  if (r.left < -2 || r.right > vw + 2 || r.top < -2 || r.bottom > vh + 2) problems.push("menu panel off screen (" + [r.left, r.top, r.right, r.bottom].map(Math.round).join(",") + ")");
}
return { problems };
`;

// ---------- WebDriver over HTTP ----------
class WebDriver {
  constructor(port) {
    this.base = `http://127.0.0.1:${port}`;
  }
  async cmd(method, path, body, timeoutMs = 60_000) {
    const res = await fetch(this.base + path, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(json.value ?? json).slice(0, 400)}`);
    return json.value;
  }
  async start(caps) {
    const v = await this.cmd("POST", "/session", { capabilities: { alwaysMatch: caps } }, 120_000);
    this.sid = v.sessionId;
    return v;
  }
  s(path) {
    return `/session/${this.sid}${path}`;
  }
  go(url) {
    return this.cmd("POST", this.s("/url"), { url });
  }
  exec(script) {
    return this.cmd("POST", this.s("/execute/sync"), { script, args: [] });
  }
  async shot(file) {
    const b64 = await this.cmd("GET", this.s("/screenshot"));
    writeFileSync(file, Buffer.from(b64, "base64"));
  }
  rect(width, height) {
    return this.cmd("POST", this.s("/window/rect"), { width, height, x: 0, y: 0 });
  }
  async quit() {
    if (this.sid) await this.cmd("DELETE", this.s("")).catch(() => {});
    this.sid = undefined;
  }
}

async function startSafariDriver(port) {
  const proc = spawn("safaridriver", ["-p", String(port)], { stdio: "inherit" });
  for (let i = 0; i < 40; i++) {
    try {
      await fetch(`http://127.0.0.1:${port}/status`, { signal: AbortSignal.timeout(2000) });
      return proc;
    } catch {
      await sleep(250);
    }
  }
  throw new Error("safaridriver did not start");
}

async function waitForPage(wd) {
  for (let i = 0; i < 40; i++) {
    const state = await wd.exec("return document.readyState").catch(() => "");
    if (state === "complete") break;
    await sleep(500);
  }
  await sleep(2500); // let hydration, fonts and animations settle
}

// ---------- iOS simulators ----------
function iosRuntimes() {
  const json = JSON.parse(sh("xcrun", ["simctl", "list", "runtimes", "--json"]));
  return json.runtimes.filter((r) => r.isAvailable && r.platform === "iOS");
}

async function runIos() {
  const runtimes = iosRuntimes();
  console.log("iOS runtimes:", runtimes.map((r) => r.version).join(", ") || "none");
  // Newest runtime of each major version (e.g. 18.x and 26.x), so we cover the
  // iOS versions people actually run.
  const byMajor = new Map();
  for (const r of runtimes) {
    const major = r.version.split(".")[0];
    const cur = byMajor.get(major);
    if (!cur || cmpVer(r.version, cur.version) > 0) byMajor.set(major, r);
  }
  // Only the newest iOS on this runner (macos-15 → 18, macos-26 → 26): every
  // simulator costs 2–4 min, and older runtimes made the first runs hit the timeout.
  // IOS_MAJOR (set per runner in the workflow) picks the version; default newest.
  const sorted = [...byMajor.values()].sort((a, b) => cmpVer(b.version, a.version));
  const want = process.env.IOS_MAJOR;
  const chosen = (want && sorted.filter((r) => r.version.split(".")[0] === want).length
    ? sorted.filter((r) => r.version.split(".")[0] === want)
    : sorted
  ).slice(0, 1);
  console.log("using:", chosen.map((r) => r.version).join(", ") || "none");

  for (const rt of chosen) {
    const supported = new Set(rt.supportedDeviceTypes.map((d) => d.name));
    for (const name of IOS_DEVICES) {
      if (!supported.has(name)) continue;
      // Time budget: stop starting new simulators so the run ends, and
      // uploads its screenshots, well before the step's limit.
      if (Date.now() - IOS_STARTED > IOS_BUDGET_MS) {
        console.log(`skip ${name} iOS ${rt.version}: time budget used`);
        report.runs.push({ device: name, os: `iOS ${rt.version}`, skipped: "time budget used" });
        continue;
      }
      await runOneIos(rt, name).catch((e) => {
        const os = `iOS ${rt.version}`;
        const run = report.runs.find((r) => r.device === name && r.os === os);
        if (run) run.error = String(e.message || e).trim();
        else report.runs.push({ device: name, os, error: String(e.message || e).trim() });
        console.error(`✗ ${name} iOS ${rt.version}:`, e.message || e);
      });
      save();
    }
  }
}

function cmpVer(a, b) {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

// A freshly booted simulator sometimes refuses the first openurl; retry.
async function openUrl(udid, url) {
  for (let i = 1; ; i++) {
    try {
      sh("xcrun", ["simctl", "openurl", udid, url]);
      return;
    } catch (e) {
      if (i >= 4) throw e;
      console.log(`  openurl failed (try ${i}), retrying`);
      await sleep(5000 * i);
    }
  }
}

// Once safaridriver can't drive a simulator, don't wait 2 min on every next one.
let simDriverBroken = "";
const IOS_STARTED = Date.now();
const IOS_BUDGET_MS = (Number(process.env.IOS_BUDGET_MIN) || 32) * 60_000;

async function runOneIos(rt, name) {
  const label = `${name} · iOS ${rt.version}`;
  console.log(`\n=== ${label} (${new Date().toISOString().slice(11, 19)})`);
  const type = rt.supportedDeviceTypes.find((d) => d.name === name).identifier;
  const udid = sh("xcrun", ["simctl", "create", `dc-${slug(name)}`, type, rt.identifier]).trim();
  const run = { device: name, os: `iOS ${rt.version}`, udid, pages: [], driver: null };
  report.runs.push(run);
  try {
    sh("xcrun", ["simctl", "boot", udid]);
    sh("xcrun", ["simctl", "bootstatus", udid, "-b"], { timeout: 300_000 });
    try {
      sh("xcrun", ["simctl", "status_bar", udid, "override", "--time", "9:41", "--batteryLevel", "100", "--cellularBars", "4"]);
    } catch {}
    // Let Safari be driven by safaridriver (Settings > Safari > Advanced > Remote Automation).
    try {
      sh("xcrun", ["simctl", "spawn", udid, "defaults", "write", "com.apple.WebKit.WebContent", "RemoteAutomationEnabled", "-bool", "YES"]);
      sh("xcrun", ["simctl", "spawn", udid, "defaults", "write", "com.apple.mobilesafari", "WebDriverEnabled", "-bool", "YES"]);
    } catch {}

    // 1) Try WebDriver against the simulator: gives layout checks + menu click.
    let wd = null;
    try {
      if (simDriverBroken) throw new Error("skipped: failed on an earlier device (" + simDriverBroken + ")");
      wd = new WebDriver(4444);
      await wd.start({
        browserName: "Safari",
        platformName: "iOS",
        "safari:useSimulator": true,
        "safari:deviceUDID": udid,
      });
      run.driver = "safaridriver";
    } catch (e) {
      run.driver = "simctl-only";
      run.driverError = String(e.message || e).slice(0, 300);
      simDriverBroken ||= run.driverError.slice(0, 120);
      console.log("  safaridriver on simulator failed, screenshots only:", run.driverError);
      wd = null;
      // Safari shows a one-time tip ("View Bookmarks, Share Menu…") on its first
      // page; a warm-up load + relaunch keeps it off the real screenshots.
      await openUrl(udid, BASE + "/");
      await sleep(8000);
      try { sh("xcrun", ["simctl", "terminate", udid, "com.apple.mobilesafari"]); } catch {}
      await sleep(1500);
    }

    const prefix = join(OUT, `ios-${slug(rt.version)}-${slug(name)}`);
    for (const page of PAGES) {
      const url = BASE + page.path;
      const entry = { page: page.id, url, problems: [] };
      if (wd) {
        await wd.go(url);
        await waitForPage(wd);
        const res = await wd.exec(LAYOUT_CHECK_JS).catch((e) => ({ problems: ["check failed: " + e.message] }));
        Object.assign(entry, { problems: res.problems || [], vw: res.vw, vh: res.vh, ua: res.ua });
      } else {
        await openUrl(udid, url);
        await sleep(9000);
      }
      entry.screenshot = `${prefix}-${page.id}.png`;
      sh("xcrun", ["simctl", "io", udid, "screenshot", entry.screenshot]);
      run.pages.push(entry);
      console.log(`  ${page.id}: ${entry.problems.length ? entry.problems.join("; ") : "ok"}`);

      if (page.id === "home" && wd) {
        const menu = { page: "home-menu", url, problems: [] };
        const r1 = await wd.exec(MENU_CHECK_JS).catch((e) => ({ problems: ["menu click failed: " + e.message] }));
        if (r1.clicked) {
          await sleep(800);
          const r2 = await wd.exec(MENU_AFTER_JS).catch((e) => ({ problems: ["menu check failed: " + e.message] }));
          menu.problems = r2.problems || [];
        } else {
          menu.problems = r1.problems || [];
          menu.skipped = r1.skipped;
        }
        menu.screenshot = `${prefix}-home-menu.png`;
        sh("xcrun", ["simctl", "io", udid, "screenshot", menu.screenshot]);
        run.pages.push(menu);
        console.log(`  home-menu: ${menu.problems.length ? menu.problems.join("; ") : menu.skipped || "ok"}`);
      }
    }
    if (wd) await wd.quit();
  } finally {
    try { sh("xcrun", ["simctl", "shutdown", udid]); } catch {}
    try { sh("xcrun", ["simctl", "delete", udid]); } catch {}
  }
}

// ---------- macOS Safari ----------
async function runMac() {
  const ver = (() => {
    try { return sh("sw_vers", ["-productVersion"]).trim(); } catch { return "?"; }
  })();
  const safari = (() => {
    try { return sh("defaults", ["read", "/Applications/Safari.app/Contents/Info", "CFBundleShortVersionString"]).trim(); } catch { return "?"; }
  })();
  for (const size of MAC_SIZES) {
    const run = { device: size.id, os: `macOS ${ver} · Safari ${safari}`, pages: [], driver: "safaridriver" };
    report.runs.push(run);
    console.log(`\n=== ${size.id} (macOS ${ver}, Safari ${safari})`);
    const wd = new WebDriver(4444);
    try {
      await wd.start({ browserName: "safari" });
      await wd.rect(size.width, size.height);
      for (const page of PAGES) {
        const url = BASE + page.path;
        await wd.go(url);
        await waitForPage(wd);
        const res = await wd.exec(LAYOUT_CHECK_JS).catch((e) => ({ problems: ["check failed: " + e.message] }));
        const entry = { page: page.id, url, problems: res.problems || [], vw: res.vw, vh: res.vh };
        entry.screenshot = join(OUT, `mac-${size.id}-${page.id}.png`);
        await wd.shot(entry.screenshot);
        run.pages.push(entry);
        console.log(`  ${page.id}: ${entry.problems.length ? entry.problems.join("; ") : "ok"}`);

        // Open the header search (signed-out, like most visitors) and check its panel.
        if (page.id === "home") {
          const s = { page: "home-search", url, problems: [] };
          const r1 = await wd.exec(SEARCH_OPEN_JS).catch((e) => ({ problems: ["search click failed: " + e.message] }));
          if (r1.clicked) {
            await sleep(800);
            const r2 = await wd.exec(SEARCH_AFTER_JS).catch((e) => ({ problems: ["search check failed: " + e.message] }));
            s.problems = r2.problems || [];
          } else s.problems = r1.problems || ["no search button"];
          s.screenshot = join(OUT, `mac-${size.id}-home-search.png`);
          await wd.shot(s.screenshot);
          run.pages.push(s);
          console.log(`  home-search: ${s.problems.length ? s.problems.join("; ") : "ok"}`);
        }
      }
    } catch (e) {
      run.error = String(e.message || e);
      console.error(`✗ ${size.id}:`, run.error);
    } finally {
      await wd.quit();
      save();
    }
  }
}

// ---------- summary ----------
// Mac Safari (real safaridriver) is reliable, so only its problems fail the
// run (and GitHub emails the owner). The iPhone simulators' driver times out
// now and then, so their rows are warnings in the Summary, not an alarm.
export const isMacRun = (r) => /^macOS/.test(r.os || "");

export function summarize(rep) {
  const lines = [`## Device check · ${rep.base}`, ""];
  let bad = 0;
  let alarm = 0;
  lines.push("| Device | OS | Driver | Result |", "|---|---|---|---|");
  for (const r of rep.runs) {
    const probs = (r.pages || []).flatMap((p) => p.problems.map((x) => `${p.page}: ${x}`));
    if (r.error) probs.unshift("ERROR: " + r.error);
    if (probs.length) bad++;
    if (probs.length && isMacRun(r)) alarm++;
    const ok = r.skipped ? `⏭️ ${r.skipped}` : r.driver === "simctl-only" ? `📷 screenshots only (${(r.pages || []).length} pages, no layout checks)` : "✅";
    const mark = isMacRun(r) ? "❌ " : "⚠️ ";
    lines.push(`| ${r.device} | ${r.os} | ${r.driver ?? "-"} | ${probs.length ? mark + probs.join("<br>") : ok} |`);
  }
  lines.push("", bad ? `**${bad} device(s) with problems** (${alarm} on Mac Safari = real; ⚠️ iPhone simulator rows are often the driver timing out). Screenshots: artifact \`device-check\`.` : "All devices OK. Screenshots: artifact `device-check`.");
  return { markdown: lines.join("\n"), bad, alarm };
}

async function main() {
  const driver = await startSafariDriver(4444).catch((e) => {
    console.error(e.message);
    return null;
  });
  try {
    // Mac first: quick and reliable, so a slow simulator can't cost us its results.
    if (ONLY !== "ios") await runMac();
    if (ONLY !== "mac") await runIos();
  } finally {
    driver?.kill();
  }
  report.finishedAt = new Date().toISOString();
  const { markdown, alarm } = save();
  console.log("\n" + markdown);
  if (alarm && process.env.DEVICE_CHECK_FAIL_ON_PROBLEMS === "1") process.exit(1);
}

// Written after every device, so a killed run still leaves its results
// (the workflow copies summary.md into the run's Summary tab).
function save() {
  writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));
  const s = summarize(report);
  writeFileSync(join(OUT, "summary.md"), s.markdown);
  return s;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
