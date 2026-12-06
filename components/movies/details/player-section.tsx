"use client";

import { forwardRef, useEffect, useMemo, useRef, useState } from "react";
import { preconnect } from "react-dom";
import { AudioLines, Captions, History, MonitorPlay, Play, RotateCcw, Server, ShieldCheck, SlidersHorizontal, Star, X } from "lucide-react";
import { Spinner } from "@/components/ui/loader";
import { FadeInImage } from "@/components/ui/fade-in-image";
import { useTranslation } from "@/lib/i18n/locale-context";
import type { TranslationKey } from "@/lib/i18n/dictionary";
import { AdblockPrompt } from "@/components/movies/details/adblock-prompt";
import { AdminBgAudioNote } from "@/components/movies/details/admin-bg-audio-note";
import { AdminSubtitleNote } from "@/components/movies/details/admin-subtitle-note";
import { SubtitleRequest } from "@/components/movies/details/subtitle-request";
import { SubtitleOverlay } from "@/components/movies/details/subtitle-overlay";
import { useWatchingPresence } from "@/lib/use-watching-presence";
import { track } from "@/lib/analytics";
import { useEstimatedProgressRecorder, useWatchProgressRecorder } from "@/lib/use-watch-progress-recorder";
import { clearProgress, formatPlaybackTime, getResumeSeconds, useWatchProgressReady } from "@/lib/watch-progress";
import { embedmasterSeekCommand, isEmbedmasterReady, OWN_MEDIA_PROVIDER } from "@/lib/player-telemetry";
import { ownPlayerUrl } from "@/lib/self-hosted-media";
import type { WatchingTarget } from "@/lib/watching";

type VidsrcRef =
  | {
      kind: "movie";
      tmdbId: string;
    }
  | {
      kind: "tv";
      tmdbId: string;
      season: string;
      episode: string;
    };

type PlayerSectionProps = {
  videoUrl: string;
  title?: string;
  poster?: string | null;
};

/**
 * Parse the original vidsrc URL so we can construct
 * the other two player URLs from the same TMDB id.
 */
function parseVidsrcUrl(videoUrl: string): VidsrcRef | null {
  const tv = videoUrl.match(
    /\/embed\/tv\/(\d+)\/(\d+)\/(\d+)/
  );

  if (tv) {
    return {
      kind: "tv",
      tmdbId: tv[1],
      season: tv[2],
      episode: tv[3],
    };
  }

  const movie = videoUrl.match(
    /\/embed\/movie\/(\d+)/
  );

  if (movie) {
    return {
      kind: "movie",
      tmdbId: movie[1],
    };
  }

  return null;
}

/**
 * Add query parameters safely to a URL.
 */
function appendParams(
  url: string,
  params: Record<string, string | undefined>
): string {
  try {
    const parsed = new URL(url);

    for (const [key, value] of Object.entries(params)) {
      if (value) {
        parsed.searchParams.set(key, value);
      }
    }

    return parsed.toString();
  } catch {
    return url;
  }
}

/**
 * Safari/iOS still only expose the prefixed Fullscreen API.
 */
type PrefixedFullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void>;
};

type PrefixedFullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void>;
};

function getFullscreenElement(): Element | null {
  const doc = document as PrefixedFullscreenDocument;
  return document.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

function requestFullscreen(el: HTMLElement) {
  const target = el as PrefixedFullscreenElement;
  return (target.requestFullscreen ?? target.webkitRequestFullscreen)?.call(target);
}

/**
 * iPhone Safari (and every iPhone browser, since they're all WebKit) has no
 * Fullscreen API for anything but a bare <video> — `requestFullscreen` and
 * `webkitRequestFullscreen` simply don't exist on other elements there.
 */
function canRequestFullscreen(el: HTMLElement): boolean {
  const doc = document as PrefixedFullscreenDocument & {
    webkitFullscreenEnabled?: boolean;
  };
  const target = el as PrefixedFullscreenElement;
  return Boolean(
    (document.fullscreenEnabled || doc.webkitFullscreenEnabled) &&
      (target.requestFullscreen || target.webkitRequestFullscreen)
  );
}

function exitFullscreen() {
  const doc = document as PrefixedFullscreenDocument;
  return (document.exitFullscreen ?? doc.webkitExitFullscreen)?.call(document);
}

/**
 * Default language used by the player providers' own bundled subtitles.
 */
const DEFAULT_SUBTITLE_LANG = "bg";

/**
 * vidsrc.icu -> vidsrc.sh (VidSrc's main domain; vidsrc.sh until 2026-12-06,
 * an older mirror of the same player: same messages, same `sub_url`/`startAt`/
 * `ds_lang`, checked side by side on Sugar Baby, 1267217).
 *
 * <SubtitleOverlay> never renders on this player. When we have our own
 * Bulgarian subtitles, they go straight into its own player via `sub_url`
 * (shows up as "Custom subtitle" in its captions menu, preselected) — so
 * they work with its own fullscreen and rotation on every device, no
 * overlay needed. Verified 2026-10-10 on Inception (27205). `sub_url` has
 * to be absolute: their player fetches it from its own origin (our
 * /api/subtitles route already sends CORS headers for that).
 * Otherwise, ask it to preselect its own bundled Bulgarian track.
 * `startAt` (seconds) is passed down through both of its wrapper pages to
 * the player itself (checked 2026-11-07: `"startAt":500` in its config).
 */
function toPlayableUrl(videoUrl: string, subtitleUrl: string | undefined, startAt: string | undefined): string {
  const playableUrl = videoUrl.replace(
    "vidsrc.icu",
    "vidsrc.sh"
  );

  return appendParams(playableUrl, {
    autoplay: "1",
    sub: DEFAULT_SUBTITLE_LANG,
    ds_lang: DEFAULT_SUBTITLE_LANG,
    startAt,
    sub_url: subtitleUrl
      ? new URL(subtitleUrl, window.location.origin).toString()
      : undefined,
  });
}

/**
 * VidFast's own controls are rendered this much smaller — see the iframe
 * below. Their embed has no size/scale option (documented params: title,
 * poster, autoPlay, startAt, theme, server, hideServer, fullscreenButton,
 * chromecast, sub, nextButton, autoNext), and CSS can't reach into a
 * cross-origin iframe, so the iframe itself is laid out at 1/scale of the
 * box and scaled back down: the video still fills the frame, everything
 * drawn on top of it shrinks.
 */
const VIDFAST_UI_SCALE = 0.7;

/** VidFast's accent color (their `theme` param, hex without the #). */
const VIDFAST_THEME = "2980B9";

/**
 * VidFast
 *
 * Always in blue (theme), with the poster shown before playback, and
 * without their big title overlay and the Chromecast button. For episodes,
 * also their "next episode" button and auto-advance to the next one.
 *
 * When we have our own Bulgarian subtitles, <SubtitleOverlay> renders them
 * on top of this player (see `vidfastUsesOurSubs` below), so its own
 * bundled track is left off to avoid two subtitles at once, and so is its
 * fullscreen button — ours takes its place, and theirs would fullscreen
 * just the iframe and hide our subtitles.
 * Otherwise, same as vidsrc.sh above: ask it to preselect Bulgarian.
 */
function toVidfastUrl(ref: VidsrcRef, withOwnSubtitles: boolean, startAt: string | undefined): string {
  const path =
    ref.kind === "movie"
      ? `movie/${ref.tmdbId}`
      : `tv/${ref.tmdbId}/${ref.season}/${ref.episode}`;

  const common = {
    autoPlay: "true",
    title: "false",
    poster: "true",
    theme: VIDFAST_THEME,
    chromecast: "false",
    startAt,
    ...(ref.kind === "tv"
      ? { nextButton: "true", autoNext: "true" }
      : {}),
  };

  return appendParams(
    `https://vidfast.vc/${path}`,
    withOwnSubtitles
      ? { ...common, fullscreenButton: "false" }
      : {
          ...common,
          sub: DEFAULT_SUBTITLE_LANG,
          lang: DEFAULT_SUBTITLE_LANG,
        }
  );
}

/**
 * CineSrc — subtitles live inside its own player, like players 1–3 in the
 * picker (EmbedMaster, vidsrc.sh, VidLink) — no <SubtitleOverlay> on it
 * any more (parked, see CINESRC_OVERLAY_PARKED below).
 *
 * Unlike those three, it can't be handed our own file: checked its player
 * bundle 2026-10-11 — no URL param or postMessage command takes a subtitle
 * URL. Its docs list no subtitle params at all, but the player does read
 * two undocumented ones:
 * - `subtitlelang` — preselects a track in that language from its own
 *   catalogue (its bundled tracks + OpenSubtitles via its own search) and
 *   switches it on by itself. Has Bulgarian for e.g. Inception, but not for
 *   every title (none for The Dark Knight).
 * - `subtitles` — "auto" / "off".
 * The only way in for *our* file is its "Upload Subtitle" button (CC menu),
 * by hand. (The step-by-step guide for that was taken off 2026-11-13.)
 */
function toCinesrcUrl(ref: VidsrcRef, startAt: string | undefined): string {
  const path =
    ref.kind === "movie"
      ? `movie/${ref.tmdbId}`
      : `tv/${ref.tmdbId}`;

  return appendParams(`https://cinesrc.st/embed/${path}`, {
    autoplay: "true",
    subtitles: "auto",
    subtitlelang: DEFAULT_SUBTITLE_LANG,
    // Documented: `t` starts there; without continueprompt=false it first asks
    // "Continue / Restart", which our own poster has already answered.
    t: startAt,
    continueprompt: startAt ? "false" : undefined,
    ...(ref.kind === "tv"
      ? {
          s: ref.season,
          e: ref.episode,
        }
      : {}),
  });
}

/**
 * VidLink — takes our own subtitle file directly (documented `sub_file`: a
 * direct link to a .vtt, plus `sub_label`), so the subtitles live inside
 * its own player — its own captions menu, styling and fullscreen — instead
 * of in <SubtitleOverlay> on top of it. Same catch as EmbedMaster: it never
 * turns our track on by itself, so <ManualSubtitlesHint> asks the viewer
 * to. (It renders cues itself — the <video>'s own <track> for it always
 * reports an error, which says nothing about whether ours show.) Only
 * offered when we have our own Bulgarian subtitles. `sub_file` has to be
 * absolute: their player fetches it from its own origin (our
 * /api/subtitles route already sends CORS headers for that).
 */
function toVidlinkUrl(ref: VidsrcRef, subtitleUrl: string, startAt: string | undefined): string {
  const path =
    ref.kind === "movie"
      ? `movie/${ref.tmdbId}`
      : `tv/${ref.tmdbId}/${ref.season}/${ref.episode}`;

  return appendParams(`https://vidlink.pro/${path}`, {
    autoplay: "true",
    sub_file: new URL(subtitleUrl, window.location.origin).toString(),
    sub_label: "Български",
    startAt,
  });
}

/**
 * EmbedMaster — the best picture we've found (several servers per title,
 * YesMovies often 4K), and it takes our own subtitle file directly
 * (documented `sub_url[]` + `sub_label[]`), so it lands in its own captions
 * menu — no <SubtitleOverlay>, its own fullscreen just works.
 *
 * Two catches, verified 2026-10-10 on Inception, Unabomber and Animals:
 * it never turns our track on by itself (despite their docs saying it does),
 * and it opens on whatever server it picks first (often 720p). Neither can
 * be set from outside — no URL param, no postMessage command — so
 * <ManualSubtitlesHint> below tells the viewer to do both by hand.
 * `sub_url[]` has to be absolute, same as vidsrc.sh's `sub_url`.
 */
function toEmbedmasterUrl(ref: VidsrcRef, subtitleUrl: string): string {
  const path =
    ref.kind === "movie"
      ? `movie/${ref.tmdbId}`
      : `tv/${ref.tmdbId}/${ref.season}/${ref.episode}`;

  return appendParams(`https://embedmaster.link/${path}`, {
    // Our own Play button already stands in for their welcome page.
    welcome_page: "off",
    autoplay: "on",
    "sub_url[]": new URL(subtitleUrl, window.location.origin).toString(),
    "sub_label[]": "Български",
  });
}

/**
 * Shown over EmbedMaster and VidLink once playback starts with our
 * subtitles in them — the viewer has to switch them on (and, on
 * EmbedMaster, pick the best server) themselves, see the URL builders
 * above. Only the card itself takes clicks; it hides on its own after a
 * while, or with its close button.
 *
 * (VaPlayer / vaplayer.ru was tried here too, 2026-10-10 — it does take
 * our file and usually selects it by itself, but too often showed "all
 * servers failed", so it was dropped.)
 */
const MANUAL_SUBS_HINT_MS = 15_000;

type ManualSubtitlesHintProps = { variant: "embedmaster" | "vidlink" };

/** EmbedMaster keeps the most viewers past 10 minutes (PostHog, 7 days to
 *  2026-12-05: 30%, the others 2–13%), so its button says so. */
const BEST_QUALITY_PLAYER: ProviderId = 5;

/**
 * Under the player whenever EmbedMaster is picked, and it stays: its first
 * server is sometimes poor (low quality or subtitles out of sync, mostly on
 * movies out for about a month), and only its own "Server" button, top left
 * inside the frame, fixes that — we can't press it from outside. The 15 s
 * <ManualSubtitlesHint> over the picture was missed (viewers even clicked
 * the hint itself) and 160 switches a week left EmbedMaster for weaker
 * players instead.
 */
function ServerTip() {
  const { t } = useTranslation();
  return (
    <div
      role="note"
      className="mt-3 flex w-full max-w-[80rem] items-start gap-3 rounded-2xl border border-amber-300/25 bg-amber-400/[0.07] p-3 sm:p-4"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-300/15 text-amber-200">
        <Server size={18} aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-white">{t("player.serverTipTitle")}</p>
        <p className="mt-0.5 text-xs text-white/70 sm:text-sm">{t("player.serverTip")}</p>
      </div>
    </div>
  );
}

function ManualSubtitlesHint(props: ManualSubtitlesHintProps) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), MANUAL_SUBS_HINT_MS);
    return () => clearTimeout(timer);
  }, []);

  if (!visible) return null;

  return (
    <div className="pointer-events-none absolute inset-x-0 top-12 z-20 flex justify-center px-3 sm:top-14">
      <div
        role="status"
        className="pointer-events-auto flex max-w-md items-start gap-3 rounded-2xl border border-white/15 bg-black/75 p-3 text-white shadow-[0_8px_28px_rgba(0,0,0,0.55)] backdrop-blur-md sm:p-4"
      >
        <Captions size={20} className="mt-0.5 shrink-0 text-emerald-400" />
        <div className="min-w-0">
          <p className="text-sm font-semibold">{t("player.manualSubsTitle")}</p>
          <p className="mt-0.5 text-xs whitespace-pre-line text-white/75 sm:text-sm">
            {t(
              props.variant === "embedmaster"
                ? "player.manualSubsSteps"
                : "player.manualSubsStepsNoServer"
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setVisible(false)}
          aria-label={t("common.close")}
          className="-m-1 shrink-0 cursor-pointer rounded-full p-1 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}

/**
 * 7 is ZenoPlay's VidHide player ("BG Player 2") for a movie with a
 * Bulgarian dub — its own embed page, Bulgarian audio by default (the
 * playlist's DEFAULT rendition). Listed first and selected when the movie
 * has one.
 *
 * The embed itself, because the stream links VidHide signs only play on the
 * network that resolved them: resolved on our server (Render, asn=7029)
 * the CDN answers a viewer with 403 (verified 2026-11-01), and a browser
 * can't resolve them itself — the embed page sends no CORS headers. Loaded
 * in the viewer's browser, the embed resolves them there. It refuses to play
 * sandboxed ("not available due to sandboxed iframe"), so it has the
 * beforeunload guard like the other unsandboxed players. The Android app
 * has our own ad-free player instead (it can read the embed: no CORS there).
 */
type ProviderId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

const BG_AUDIO_PLAYER: ProviderId = 7;

/**
 * 8 is the second БГ аудио source: a player from filmi2k.com's "BG Audio"
 * tag (LuluStream, VOE, Uqload, Streamtape, DoodStream…), its embed page as
 * it is — the taker service picks the host. Sent with no Referer: DoodStream
 * answers "Video embed restricted for this domain" to ours, and the others
 * play either way (checked 2026-11-03). After ZenoPlay's when both exist.
 */
const BG_AUDIO_PLAYER_2: ProviderId = 8;

/**
 * 9 is our own licensed copy of the movie (lib/self-hosted-media.ts: a file
 * in our Blomp storage, found by the TMDB id in its name), played by our own
 * page public/bg-player.html with a link that expires. When there is one it
 * leads the list — before ZenoPlay and filmi2k — and is selected. It reports
 * its real position (BG_AUDIO_PROGRESS), so no estimate is needed.
 */
const OWN_MEDIA_PLAYER: ProviderId = OWN_MEDIA_PROVIDER as ProviderId;

const BG_AUDIO_PLAYERS: ReadonlySet<ProviderId> = new Set([BG_AUDIO_PLAYER, BG_AUDIO_PLAYER_2, OWN_MEDIA_PLAYER]);

/**
 * VidSpark — plays inside our sandbox (no sandbox checks anywhere in its
 * player; its pop-under ad script can't open anything there), so no ads.
 *
 * Takes no subtitle file of ours from outside — checked its bundle and
 * server 2026-10-11: only `v`, `startAt`, `t` and `theme` are read from the
 * URL, the page comes back byte-for-byte the same with any `sub_url` /
 * `sub_file` / `sub` added, and its postMessage commands are playback only.
 * Its own subtitles come from its own backend. What it does have is an
 * "Upload Subtitles" item in its Captions menu (.srt/.vtt/.ass/.ssa) for
 * ours, by hand. (The step-by-step guide for that was taken off 2026-11-13.)
 */
function toVidsparkUrl(ref: VidsrcRef, startAt: string | undefined): string {
  return appendParams(
    ref.kind === "movie"
      ? `https://vidspark.to/movie/${ref.tmdbId}`
      : `https://vidspark.to/tv/${ref.tmdbId}/${ref.season}/${ref.episode}`,
    { startAt }
  );
}

/** The players that can be told where to start: by their URL, or EmbedMaster (5) by a message. */
const RESUMABLE_PLAYERS: ReadonlySet<ProviderId> = new Set([1, 2, 3, 4, 5, 6, OWN_MEDIA_PLAYER]);

const RESUME_HINT_MS = 10_000;

/**
 * For players we can't send to a position. It lets clicks through, because it
 * sits over their controls while it's up.
 */
function ResumeManualHint({ seconds }: { seconds: number }) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), RESUME_HINT_MS);
    return () => clearTimeout(timer);
  }, []);

  if (!visible) return null;

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-14 z-20 flex justify-center px-3">
      <div
        role="status"
        className="flex max-w-md items-center gap-2.5 rounded-2xl border border-white/15 bg-black/75 px-3 py-2 text-xs text-white shadow-[0_8px_28px_rgba(0,0,0,0.55)] backdrop-blur-md sm:text-sm"
      >
        <History size={18} className="shrink-0 text-sky-400" />
        <p className="min-w-0">{t("player.resumeManual", { time: formatPlaybackTime(seconds) })}</p>
      </div>
    </div>
  );
}


/**
 * Pop-up / redirect ads. They run inside the provider's cross-origin
 * iframe, so nothing on our page can intercept them — except the iframe's
 * `sandbox` attribute: without `allow-popups` it can't open new tabs, and
 * without `allow-top-navigation` it can't send this tab to another site.
 *
 * Only CineSrc (3) and VidSpark (6, see below) play inside a sandbox. Checked 2026-10-11 on
 * Inception: vidsrc.sh ("can't be embedded in a sandboxed frame"),
 * VidFast and VidLink ("Please Disable Sandbox") and EmbedMaster
 * ("Sandbox detected") all refuse to start. Those get the
 * `beforeunload` guard in PlayerSection instead.
 *
 * VidSpark (6) plays inside a sandbox too.
 */
const SANDBOXED_PLAYERS: ReadonlySet<ProviderId> = new Set([3, 6]);

const PLAYER_SANDBOX =
  "allow-scripts allow-same-origin allow-forms allow-presentation allow-orientation-lock allow-pointer-lock";

/** Above the player while a sandboxed (ad-free) one is selected. */
function NoAdsBanner() {
  const { t } = useTranslation();

  return (
    <div
      role="status"
      className="mb-4 flex w-full max-w-[80rem] items-center gap-3 rounded-2xl border border-emerald-400/30 bg-gradient-to-r from-emerald-500/15 via-emerald-400/[0.07] to-transparent p-3 shadow-[0_8px_32px_-12px_rgba(16,185,129,0.45)] backdrop-blur-md sm:p-4"
    >
      <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-300/30">
        <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/20 [animation-iteration-count:2]" />
        <ShieldCheck size={20} className="relative" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-emerald-200 sm:text-base">
          {t("player.noAds")}
        </p>
        <p className="text-xs text-white/70 sm:text-sm">
          {t("player.noAdsDetail")}
        </p>
      </div>
    </div>
  );
}

/**
 * How our Bulgarian subtitles get into each player — a small tag on the
 * picker button's bottom edge (the "no ads" one sits on its top edge), so
 * viewers know up front what, if anything, they'll have to do. Only while
 * we have our own subtitles for the title:
 * - "select": in the player's own captions menu, switched on by hand
 *   (EmbedMaster, vidsrc.sh once its URL carries them)
 * - "builtin": built into the player (VidLink)
 * - "download": download ours and upload them into the player
 *   (CineSrc, VidSpark)
 * VidFast (our own overlay) gets none.
 */
type SubtitlesMode = "select" | "builtin" | "download";

const SUBTITLES_MODE_LABEL: Record<SubtitlesMode, TranslationKey> = {
  select: "player.subsModeSelect",
  builtin: "player.subsModeBuiltin",
  download: "player.subsModeDownload",
};

/**
 * VidLink (listed third) is on trial: as of 2026-10-10 it played
 * Unabomber in 1080p with our subtitles, but Animals and Fall 2 never
 * started (their stream host answered 503 every time). Flip this off to
 * drop it again.
 */
const VIDLINK_ENABLED = true;

/**
 * VidLink's stream fails often (see above), and when it does its player
 * just spins forever — no error, no event. It does post documented
 * `PLAYER_EVENT` messages ("play", "timeupdate", …) once the video really
 * runs, so if none arrives this long after it's opened, we move the viewer
 * to vidsrc.sh (our subtitles switch on there by themselves).
 */
const VIDLINK_ORIGIN = "https://vidlink.pro";
const VIDLINK_START_TIMEOUT_MS = 15_000;
const VIDLINK_FALLBACK_PLAYER: ProviderId = 1;

/** How long the "switched you to another player" note stays up. */
const AUTO_SWITCH_NOTICE_MS = 8_000;

/**
 * The playback position in one of VidLink's `PLAYER_EVENT` "timeupdate"
 * messages, or null for anything else. A single "timeupdate" proves
 * nothing — it also fires while their player restores saved progress on a
 * video that never actually starts (seen on Unabomber, stuck at 0:00) —
 * so the watchdog below waits for the position to really move.
 */
function vidlinkTimeupdate(event: MessageEvent): number | null {
  if (event.origin !== VIDLINK_ORIGIN) return null;
  const message = event.data as
    | { type?: unknown; data?: { event?: unknown; currentTime?: unknown } }
    | null
    | undefined;
  const currentTime = message?.data?.currentTime;
  return message?.type === "PLAYER_EVENT" &&
    message.data?.event === "timeupdate" &&
    typeof currentTime === "number" &&
    Number.isFinite(currentTime)
    ? currentTime
    : null;
}

/**
 * How much real playback VidLink has to report to count as playing: the
 * sum of small forward steps between consecutive "timeupdate"s. A bigger
 * jump (in either direction) is a seek — e.g. restoring saved progress —
 * and doesn't count.
 */
const VIDLINK_PROGRESS_PROOF_S = 1;
const VIDLINK_MAX_PLAYBACK_STEP_S = 5;

function AutoSwitchNotice({ from, to }: { from: number; to: number }) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), AUTO_SWITCH_NOTICE_MS);
    return () => clearTimeout(timer);
  }, []);

  if (!visible) return null;

  return (
    <div className="pointer-events-none absolute inset-x-0 top-12 z-20 flex justify-center px-3 sm:top-14">
      <div
        role="status"
        className="pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl border border-white/15 bg-black/75 p-3 text-sm text-white shadow-[0_8px_28px_rgba(0,0,0,0.55)] backdrop-blur-md sm:p-4"
      >
        <MonitorPlay size={20} className="shrink-0 text-sky-400" />
        <p className="min-w-0">{t("player.autoSwitched", { from, to })}</p>
        <button
          type="button"
          onClick={() => setVisible(false)}
          aria-label={t("common.close")}
          className="-m-1 shrink-0 cursor-pointer rounded-full p-1 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}

export const PlayerSection = forwardRef<
  HTMLDivElement,
  PlayerSectionProps
>(function PlayerSection(
  {
    videoUrl,
    title,
    poster,
  },
  forwardedRef
) {
  const { t } = useTranslation();

  const [isFrameLoading, setIsFrameLoading] =
    useState(true);

  const vidsrcRef = useMemo(
    () =>
      videoUrl
        ? parseVidsrcUrl(videoUrl)
        : null,
    [videoUrl]
  );

  // Where our own Bulgarian subtitles for this movie / episode would be.
  const subtitleCheckUrl = useMemo(
    () =>
      !vidsrcRef
        ? null
        : vidsrcRef.kind === "movie"
          ? `/api/subtitles/${encodeURIComponent(vidsrcRef.tmdbId)}`
          : `/api/subtitles/${encodeURIComponent(vidsrcRef.tmdbId)}/${vidsrcRef.season}/${vidsrcRef.episode}`,
    [vidsrcRef]
  );

  // Whether *we* have our own Bulgarian subtitles for this title — checked
  // client-side, in the background, by the effect below (see its doc
  // comment for why this can no longer be a prop resolved before this
  // component ever mounts). Starts as "no subtitles" and flips to the real
  // answer once/if the check resolves; never blocks anything above.
  // Remembered together with the URL it was found for, so picking another
  // episode reads as "no subtitles" again straight away, until its own
  // check resolves.
  const [ownSubtitles, setOwnSubtitles] = useState<{
    url: string;
    vidsrc: boolean;
    vidfast: boolean;
  } | null>(null);
  const currentOwnSubtitles =
    ownSubtitles && ownSubtitles.url === subtitleCheckUrl
      ? ownSubtitles
      : null;
  // The check URL the subtitle check answered "none" (404) for — only then
  // is <SubtitleRequest> offered; a slow / down service offers nothing.
  const [missingSubtitlesFor, setMissingSubtitlesFor] = useState<string | null>(null);
  const subtitlesMissing = missingSubtitlesFor !== null && missingSubtitlesFor === subtitleCheckUrl;
  // Bumped when a requested subtitle is ready, to run the check again.
  const [subtitleRecheck, setSubtitleRecheck] = useState(0);
  const subtitleUrl = currentOwnSubtitles?.url;

  /**
   * Only when we have our own Bulgarian subtitles: EmbedMaster is added
   * first and becomes the default (best picture; our subtitles go into its
   * own player, switched on by hand — see toEmbedmasterUrl), then
   * vidsrc.sh (ours in its own player, switched on by itself), then
   * VidLink (switched on by hand, while VIDLINK_ENABLED — and swapped for
   * vidsrc.sh automatically when it doesn't start). VidFast still gets
   * <SubtitleOverlay> (toggle/download/info + our fullscreen button) as a
   * fallback; CineSrc and VidSpark (Players 5 and 6 then) — both ad-free in
   * a sandbox — offer ours for upload into their own menus (see
   * toCinesrcUrl / toVidsparkUrl).
   *
   * Without our subtitles it's just vidsrc.sh, VidFast, CineSrc, VidSpark —
   * each with its own bundled subtitles.
   */
  const hasOwnSubtitles = Boolean(subtitleUrl);

  /**
   * Whether vidsrc.sh's URL carries our `sub_url`. Same rule as
   * `vidfastUsesOurSubs` below: decided once, when the subtitle check
   * resolves, and only if the viewer isn't already watching vidsrc.sh by
   * then — adding it would reload the iframe mid-playback. (EmbedMaster
   * needs no such flag: it's only ever listed once our subtitles exist.)
   */
  const vidsrcUsesOurSubs =
    currentOwnSubtitles?.vidsrc ?? false;

  /**
   * Whether VidFast's URL was built without its own subtitle track, i.e.
   * whether our overlay should render on it. Decided once, when the
   * subtitle check resolves — and only if the viewer isn't already
   * watching VidFast by then, since switching its URL would reload the
   * iframe mid-playback.
   */
  const vidfastUsesOurSubs =
    currentOwnSubtitles?.vidfast ?? false;

  /**
   * The movie's Bulgarian-dub embed (VidHide), when ZenoPlay has one —
   * checked in the background like our subtitles (see the effect further
   * down). With it, BG_AUDIO_PLAYER leads the list and is selected unless the
   * viewer already started or picked another one. For a series episode,
   * /api/series-bg-audio answers in the same shape with only the second
   * player (zamunda.do.am's videa.hu embed), per episode.
   */
  const bgAudioCheckUrl =
    vidsrcRef?.kind === "movie"
      ? `/api/bg-audio-source/${encodeURIComponent(vidsrcRef.tmdbId)}`
      : vidsrcRef?.kind === "tv"
        ? `/api/series-bg-audio/${encodeURIComponent(vidsrcRef.tmdbId)}/${vidsrcRef.season}/${vidsrcRef.episode}`
        : null;
  const [bgAudio, setBgAudio] = useState<{
    url: string;
    /** ZenoPlay's VidHide — "" when only filmi2k has the movie. */
    embedUrl: string;
    /** filmi2k's player — "" when only ZenoPlay has it. */
    filmi2kEmbedUrl: string;
  } | null>(null);
  const currentBgAudio =
    bgAudio && bgAudio.url === bgAudioCheckUrl ? bgAudio : null;

  /** Our own licensed copy of this movie (see OWN_MEDIA_PLAYER), checked in the background too. */
  const ownMediaCheckUrl =
    vidsrcRef?.kind === "movie" ? `/api/own-media/${encodeURIComponent(vidsrcRef.tmdbId)}` : null;
  const [ownMedia, setOwnMedia] = useState<{ url: string; fileUrl: string } | null>(null);
  const currentOwnMedia = ownMedia && ownMedia.url === ownMediaCheckUrl ? ownMedia : null;

  const playerOrder = useMemo<
    readonly ProviderId[]
  >(
    () => {
      // VidFast (2) and VidSpark (6) are no longer offered (removed
      // 2026-11-28 at the owner's request); their code paths stay, unused.
      const embeds: ProviderId[] = hasOwnSubtitles
        ? VIDLINK_ENABLED
          ? [5, 1, 4, 3]
          : [5, 1, 3]
        : [1, 3];
      const bgAudioPlayers: ProviderId[] = [
        ...(currentBgAudio?.embedUrl ? [BG_AUDIO_PLAYER] : []),
        ...(currentBgAudio?.filmi2kEmbedUrl ? [BG_AUDIO_PLAYER_2] : []),
      ];
      return [...(currentOwnMedia ? [OWN_MEDIA_PLAYER] : []), ...bgAudioPlayers, ...embeds];
    },
    [hasOwnSubtitles, currentBgAudio, currentOwnMedia]
  );

  /** More players than fit next to the picker's title — see its layout. */
  const manyPlayers = playerOrder.length > 6;

  const [activePlayer, setActivePlayer] =
    useState<ProviderId>(1);



  const [hasStarted, setHasStarted] =
    useState(false);

  // Set when VidLink didn't start and we moved the viewer off it (see the
  // watchdog effect below) — drives <AutoSwitchNotice>. Cleared as soon as
  // they pick a player themselves.
  const [autoSwitchedFrom, setAutoSwitchedFrom] =
    useState<ProviderId | null>(null);

  // Read inside the subtitle-check effect below without making it re-run
  // (and re-fetch) every time playback starts or the viewer switches
  // players — it only needs the *latest* values at the moment the check
  // resolves, not to react to their changes itself.
  const frameRef = useRef<HTMLIFrameElement>(null);
  const hasStartedRef = useRef(hasStarted);
  useEffect(() => {
    hasStartedRef.current = hasStarted;
  }, [hasStarted]);
  const userChangedPlayerRef = useRef(false);
  const activePlayerRef = useRef(activePlayer);
  useEffect(() => {
    activePlayerRef.current = activePlayer;
  }, [activePlayer]);

  // localStorage doesn't exist on the server, so nothing about the saved
  // position can show until hydration is done.
  // Signed in, it's the account's, once they've loaded.
  const progressReady = useWatchProgressReady();
  const [restartCount, setRestartCount] = useState(0);

  /**
   * Where to start. Read again only for another episode or player (their new
   * iframe starts there) and never while playing: this goes into the iframe's
   * URL, so following the live position would reload it every few seconds.
   */
  const resumeSeconds = useMemo(
    () => (progressReady && vidsrcRef ? getResumeSeconds(vidsrcRef) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [progressReady, vidsrcRef, activePlayer, restartCount]
  );
  const startAt = resumeSeconds ? String(resumeSeconds) : undefined;

  const progressMeta = { title, image: poster };
  useWatchProgressRecorder(vidsrcRef, activePlayer, hasStarted, progressMeta);
  useEstimatedProgressRecorder(
    vidsrcRef,
    hasStarted && BG_AUDIO_PLAYERS.has(activePlayer) && activePlayer !== OWN_MEDIA_PLAYER,
    resumeSeconds,
    frameRef,
    progressMeta
  );

  // Product analytics (lib/analytics.ts): which player people start, and how
  // long it stays open with the tab visible — the embeds don't tell us the
  // real playback position, so the 10 / 30 / 60 minute marks are time on the
  // player, not time watched.
  const watchKey = vidsrcRef
    ? vidsrcRef.kind === "movie"
      ? `movie:${vidsrcRef.tmdbId}`
      : `tv:${vidsrcRef.tmdbId}:${vidsrcRef.season}:${vidsrcRef.episode}`
    : null;
  useEffect(() => {
    if (!hasStarted || !vidsrcRef) return;
    const properties = {
      kind: vidsrcRef.kind,
      tmdb_id: vidsrcRef.tmdbId,
      season: vidsrcRef.kind === "tv" ? vidsrcRef.season : undefined,
      episode: vidsrcRef.kind === "tv" ? vidsrcRef.episode : undefined,
      title,
      player: activePlayer,
      bg_audio: BG_AUDIO_PLAYERS.has(activePlayer),
      resumed: Boolean(resumeSeconds),
    };
    track("play_started", properties);
    let visibleMs = 0;
    let last = Date.now();
    const sent = new Set<number>();
    const timer = setInterval(() => {
      const now = Date.now();
      if (document.visibilityState === "visible") visibleMs += now - last;
      last = now;
      for (const minutes of [10, 30, 60]) {
        if (visibleMs >= minutes * 60_000 && !sent.has(minutes)) {
          sent.add(minutes);
          track(`watched_${minutes}_min`, properties);
        }
      }
    }, 15_000);
    return () => clearInterval(timer);
    // One "play" per title/episode and player — not per re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasStarted, watchKey, activePlayer]);

  // EmbedMaster takes no start position in its URL, only a seek once it has loaded.
  useEffect(() => {
    if (!hasStarted || activePlayer !== 5 || !resumeSeconds) return;

    function handleMessage(event: MessageEvent) {
      if (!isEmbedmasterReady(event.data)) return;
      window.removeEventListener("message", handleMessage);
      frameRef.current?.contentWindow?.postMessage(embedmasterSeekCommand(resumeSeconds!), "*");
    }

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [hasStarted, activePlayer, resumeSeconds]);

  function handleStartOver() {
    if (vidsrcRef) clearProgress(vidsrcRef);
    setRestartCount((count) => count + 1);
    setHasStarted(true);
  }

  /**
   * "Big view" — a CSS `fixed inset-0` expansion of our wrapper (iframe +
   * subtitle overlay together), not the real browser Fullscreen API.
   *
   * Our own button just toggles this directly — no privileged API, no
   * gesture requirements, always works.
   *
   * The provider's own fullscreen button (inside the cross-origin iframe)
   * fullscreens just the iframe, hiding our overlay (a sibling) behind the
   * browser's fullscreen "top layer" — no CSS reaches that from outside it.
   * Re-requesting real fullscreen on our own wrapper right after doesn't
   * work either: a click *inside* the iframe grants activation to the
   * iframe's own browsing context, not ours, so our own
   * `requestFullscreen()` call gets silently rejected. `exitFullscreen()`
   * has no such restriction though — a page can always leave fullscreen —
   * so for THAT specific case (and only that case) we let their request
   * through, immediately exit it, and fall back to a CSS "big view" that
   * doesn't need permission from anything. Their player never gets a real
   * fullscreen signal of its own, so its own controls stay their normal
   * (non-fullscreen) size, and the browser's own chrome (tabs, address bar)
   * stays visible — a real trade-off, not a bug, and the reason our own
   * button (real fullscreen, hides all of that) stays the better option.
   */
  const [isRealFullscreen, setIsRealFullscreen] =
    useState(false);

  const [isBigView, setIsBigView] =
    useState(false);

  const containerRef =
    useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleFullscreenChange() {
      const current = getFullscreenElement();

      if (current === containerRef.current) {
        setIsRealFullscreen(true);
        return;
      }

      setIsRealFullscreen(false);

      // Only for the player our overlay renders on — VidFast, once its URL
      // was built without its own subtitle track. (CineSrc used to be in
      // here too — see CINESRC_OVERLAY_PARKED.)
      const overlayIsOnActivePlayer =
        hasOwnSubtitles && activePlayer === 2 && vidfastUsesOurSubs;

      if (current && overlayIsOnActivePlayer) {
        exitFullscreen();
        setIsBigView(true);
      }
    }

    document.addEventListener(
      "fullscreenchange",
      handleFullscreenChange
    );
    document.addEventListener(
      "webkitfullscreenchange",
      handleFullscreenChange
    );

    return () => {
      document.removeEventListener(
        "fullscreenchange",
        handleFullscreenChange
      );
      document.removeEventListener(
        "webkitfullscreenchange",
        handleFullscreenChange
      );
    };
  }, [hasOwnSubtitles, activePlayer, vidfastUsesOurSubs]);

  /**
   * Escape closes the CSS big view, and the page can't scroll behind it —
   * real fullscreen already gets both of these from the browser for free.
   */
  useEffect(() => {
    if (!isBigView) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setIsBigView(false);
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Hides the site header and the mobile tab bar (see globals.css). The
    // big view sits inside the details page's `isolate` wrapper, so no
    // z-index can lift it above those two — they're simply taken away.
    document.documentElement.setAttribute("data-player-big-view", "");
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.documentElement.removeAttribute("data-player-big-view");
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isBigView]);

  function toggleFullscreen() {
    if (isBigView) {
      setIsBigView(false);
      return;
    }

    if (getFullscreenElement()) {
      exitFullscreen();
      return;
    }

    const container = containerRef.current;
    if (!container) return;

    // No real fullscreen for our wrapper here (iPhone) — fall back to the
    // CSS big view, which still covers the screen *with* our subtitles.
    // Same if the browser turns the request down for any other reason.
    if (!canRequestFullscreen(container)) {
      setIsBigView(true);
      return;
    }
    requestFullscreen(container)?.catch(() => setIsBigView(true));
  }

  /**
   * Checks, in the background, whether we have our own Bulgarian subtitles
   * for this movie. Deliberately NOT awaited by the server component that
   * renders this page (see app/movies/[slug]/page.tsx) — that used to call
   * the subtitles-taker service directly before returning any HTML at all,
   * so whenever that (Render free-tier) service was slow or fully down,
   * every single movie page waited the full 10s AbortSignal.timeout before
   * showing anything. This effect runs client-side, after the player has
   * already mounted and started playing on its default choice — a failure
   * or slow response here (caught below) just means no subtitle track for
   * this session, exactly like a genuine "not found" already behaves; it
   * can never block or break the player itself.
   *
   * If it resolves before the viewer has started playback, our subtitles
   * are wired into every player, EmbedMaster is added first and — unless
   * they've already picked a player themselves — becomes the selected one.
   * If they're already watching, the player they're on is left alone
   * (changing its URL would reload it mid-playback) and only the others
   * get them; EmbedMaster still shows up in the list.
   *
   * Series check per episode (lumo-series-subtitles-taker-svc, via
   * /api/subtitles/[tmdbId]/[season]/[episode]): picking another episode
   * starts over with no subtitles, and if the viewer was on EmbedMaster or
   * VidLink — which only exist with ours — and the new episode has none,
   * they're put back on vidsrc.sh.
   */
  useEffect(() => {
    if (!subtitleCheckUrl) return;

    let cancelled = false;
    const url = subtitleCheckUrl;

    function dropSubtitleOnlyPlayer() {
      if (activePlayerRef.current === 4 || activePlayerRef.current === 5) {
        setActivePlayer(1);
      }
    }

    // After a request was fulfilled the browser's copy is stale — ask again.
    fetch(url, { cache: subtitleRecheck ? "reload" : "force-cache" })
      .then((res) => {
        if (cancelled) return;
        if (!res.ok) {
          if (res.status === 404) setMissingSubtitlesFor(url);
          dropSubtitleOnlyPlayer();
          return;
        }
        setMissingSubtitlesFor(null);
        setOwnSubtitles({
          url,
          vidsrc: !hasStartedRef.current || activePlayerRef.current !== 1,
          vidfast: !hasStartedRef.current || activePlayerRef.current !== 2,
        });
        if (
          !hasStartedRef.current &&
          !userChangedPlayerRef.current &&
          !BG_AUDIO_PLAYERS.has(activePlayerRef.current)
        ) {
          setActivePlayer(5);
        }
      })
      .catch(() => {
        // Subtitles service unreachable/slow/down — no subtitle track for
        // this session. Never surfaced to the viewer.
        if (!cancelled) dropSubtitleOnlyPlayer();
      });

    return () => {
      cancelled = true;
    };
  }, [subtitleCheckUrl, subtitleRecheck]);

  /**
   * Whether ZenoPlay has a Bulgarian-dubbed stream of this movie (via
   * /api/bg-audio-source). Same rules as the subtitle check above: in the
   * background, never blocking the player; if it answers before playback
   * starts and the viewer hasn't picked a player, it becomes the selected
   * one (it wins over EmbedMaster — a dub over subtitles).
   */
  useEffect(() => {
    if (!bgAudioCheckUrl) return;

    let cancelled = false;
    const url = bgAudioCheckUrl;

    fetch(url)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { embedUrl?: string; filmi2kEmbedUrl?: string } | null) => {
        const embedUrl = data?.embedUrl ?? "";
        const filmi2kEmbedUrl = data?.filmi2kEmbedUrl ?? "";
        if (cancelled) return;
        if (!embedUrl && !filmi2kEmbedUrl) {
          // A series' next episode without a dub, while the dubbed player of
          // the previous one was selected: back to the first regular player.
          if (activePlayerRef.current === BG_AUDIO_PLAYER || activePlayerRef.current === BG_AUDIO_PLAYER_2) setActivePlayer(1);
          return;
        }
        // Warm the connection now, so Play doesn't wait for DNS + TLS.
        preconnect(new URL(embedUrl || filmi2kEmbedUrl).origin);
        setBgAudio({ url, embedUrl, filmi2kEmbedUrl });
        if (!hasStartedRef.current && !userChangedPlayerRef.current && activePlayerRef.current !== OWN_MEDIA_PLAYER) {
          setActivePlayer(embedUrl ? BG_AUDIO_PLAYER : BG_AUDIO_PLAYER_2);
        }
      })
      .catch(() => {
        // Service slow/down — just no БГ аудио player this time.
      });

    return () => {
      cancelled = true;
    };
  }, [bgAudioCheckUrl]);

  /** Our own copy (OWN_MEDIA_PLAYER): when there is one, it becomes player 1 and is selected. */
  useEffect(() => {
    if (!ownMediaCheckUrl) return;
    let cancelled = false;
    const url = ownMediaCheckUrl;
    fetch(url, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { url?: string } | null) => {
        if (cancelled) return;
        if (!data?.url) {
          // Another movie, without a copy of ours, while ours was selected.
          if (activePlayerRef.current === OWN_MEDIA_PLAYER) setActivePlayer(1);
          return;
        }
        preconnect(new URL(data.url).origin);
        setOwnMedia({ url, fileUrl: data.url });
        if (!hasStartedRef.current && !userChangedPlayerRef.current) setActivePlayer(OWN_MEDIA_PLAYER);
      })
      .catch(() => {
        // No own copy this time; the other players are there.
      });
    return () => {
      cancelled = true;
    };
  }, [ownMediaCheckUrl]);

  /** Our player page says the file won't play here: move on to the next player. */
  useEffect(() => {
    if (activePlayer !== OWN_MEDIA_PLAYER) return;
    function handleMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin || (event.data as { type?: string } | null)?.type !== "BG_AUDIO_FAILED") return;
      const next = playerOrder.find((provider) => provider !== OWN_MEDIA_PLAYER);
      if (next) setActivePlayer(next);
    }
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [activePlayer, playerOrder]);

  /**
   * Build all the player URLs.
   *
   * Our Bulgarian subtitles are rendered by <SubtitleOverlay> below only on
   * top of VidFast — see the comments on the URL builders above.
   */
  const player1Url = useMemo(
    () =>
      videoUrl
        ? toPlayableUrl(
            videoUrl,
            vidsrcUsesOurSubs ? subtitleUrl : undefined,
            startAt
          )
        : "",
    [videoUrl, vidsrcUsesOurSubs, subtitleUrl, startAt]
  );

  const player2Url = useMemo(
    () =>
      vidsrcRef
        ? toVidfastUrl(vidsrcRef, vidfastUsesOurSubs, startAt)
        : null,
    [vidsrcRef, vidfastUsesOurSubs, startAt]
  );

  const player3Url = useMemo(
    () =>
      vidsrcRef
        ? toCinesrcUrl(vidsrcRef, startAt)
        : null,
    [vidsrcRef, startAt]
  );

  const player4Url = useMemo(
    () =>
      vidsrcRef && subtitleUrl
        ? toVidlinkUrl(vidsrcRef, subtitleUrl, startAt)
        : null,
    [vidsrcRef, subtitleUrl, startAt]
  );

  const player5Url = useMemo(
    () =>
      vidsrcRef && subtitleUrl
        ? toEmbedmasterUrl(vidsrcRef, subtitleUrl)
        : null,
    [vidsrcRef, subtitleUrl]
  );

  const player6Url = useMemo(
    () =>
      vidsrcRef
        ? toVidsparkUrl(vidsrcRef, startAt)
        : null,
    [vidsrcRef, startAt]
  );

  /**
   * Select active player.
   */
  const playerUrls: Record<ProviderId, string | null> = {
    1: player1Url,
    2: player2Url,
    3: player3Url,
    4: player4Url,
    5: player5Url,
    6: player6Url,
    7: currentBgAudio?.embedUrl || null,
    8: currentBgAudio?.filmi2kEmbedUrl || null,
    9: currentOwnMedia
      ? ownPlayerUrl(currentOwnMedia.fileUrl, { subtitleUrl: hasOwnSubtitles ? subtitleUrl : undefined, title, startAt })
      : null,
  };
  const activeSrc = playerUrls[activePlayer] || player1Url;

  // Only when activeSrc really is that provider's URL, not the player 1
  // fallback above.
  const isSandboxed =
    SANDBOXED_PLAYERS.has(activePlayer) &&
    Boolean(playerUrls[activePlayer]);

  // See SUBTITLES_MODE_LABEL — by provider, not by its number in the
  // picker, and only for a player that really carries ours right now.
  function subtitlesModeFor(provider: ProviderId): SubtitlesMode | null {
    if (!hasOwnSubtitles || !playerUrls[provider]) return null;
    if (provider === 5 || (provider === 1 && vidsrcUsesOurSubs)) return "select";
    if (provider === 4) return "builtin";
    if (provider === 3 || provider === 6) return "download";
    return null;
  }

  /**
   * Redirect ads on the players that can't be sandboxed (see
   * SANDBOXED_PLAYERS): a click inside their iframe can navigate this
   * whole tab to an ad site. While someone is watching one of them, the
   * browser asks "Leave site?" first, so they can stay. Our own links are
   * client-side navigations and never trigger it — only leaving the page
   * for real does (incl. reload / closing the tab while watching).
   * New-tab pop-ups from those players can't be stopped from here at all;
   * that's what <AdblockPrompt> is for.
   */
  useEffect(() => {
    // Our own player page has no ads to guard against.
    if (!hasStarted || isSandboxed || activePlayer === OWN_MEDIA_PLAYER) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Still required by older Chrome/Safari to show the dialog.
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () =>
      window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasStarted, isSandboxed, activePlayer]);

  /**
   * Show loader whenever iframe source changes.
   */
  useEffect(() => {
    if (activeSrc) {
      setIsFrameLoading(true);
    }
  }, [activeSrc]);

  /**
   * New movie / episode requires clicking our Play button again.
   */
  useEffect(() => {
    setHasStarted(false);
    setAutoSwitchedFrom(null);
  }, [videoUrl]);

  /**
   * VidLink watchdog — see VIDLINK_START_TIMEOUT_MS. Armed whenever VidLink
   * is opened (per title/episode, via activeSrc); disarmed for good once
   * its "timeupdate" messages show the position actually advancing (see
   * vidlinkTimeupdate).
   *
   * A click inside the iframe (e.g. their own play button, when autoplay
   * was blocked) moves focus into it and blurs our window — that re-arms
   * the timer instead, so a viewer who's busy starting it by hand isn't
   * yanked away mid-click.
   */
  useEffect(() => {
    if (!hasStarted || activePlayer !== 4) return;

    let playing = false;
    let lastPosition: number | null = null;
    let playedSeconds = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function arm() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        setAutoSwitchedFrom(4);
        track("player_auto_switched", { from: 4, to: VIDLINK_FALLBACK_PLAYER, reason: "vidlink_no_start" });
        setActivePlayer(VIDLINK_FALLBACK_PLAYER);
      }, VIDLINK_START_TIMEOUT_MS);
    }

    function handleMessage(event: MessageEvent) {
      if (playing) return;
      const position = vidlinkTimeupdate(event);
      if (position === null) return;
      if (lastPosition !== null) {
        const step = position - lastPosition;
        if (step > 0 && step <= VIDLINK_MAX_PLAYBACK_STEP_S) {
          playedSeconds += step;
        }
      }
      lastPosition = position;
      if (playedSeconds < VIDLINK_PROGRESS_PROOF_S) return;
      playing = true;
      clearTimeout(timer);
    }

    function handleBlur() {
      if (!playing && document.activeElement instanceof HTMLIFrameElement) {
        arm();
      }
    }

    arm();
    window.addEventListener("message", handleMessage);
    window.addEventListener("blur", handleBlur);

    return () => {
      clearTimeout(timer);
      window.removeEventListener("message", handleMessage);
      window.removeEventListener("blur", handleBlur);
    };
  }, [hasStarted, activePlayer, activeSrc]);

  /**
   * Watching presence.
   */
  const watchingTarget: WatchingTarget | null =
    vidsrcRef &&
    title &&
    hasStarted
      ? {
          tmdbId: vidsrcRef.tmdbId,

          type:
            vidsrcRef.kind === "movie"
              ? "movie"
              : "series",

          title,

          season:
            vidsrcRef.kind === "tv"
              ? Number(vidsrcRef.season)
              : undefined,

          episode:
            vidsrcRef.kind === "tv"
              ? Number(vidsrcRef.episode)
              : undefined,
        }
      : null;

  useWatchingPresence(watchingTarget, activePlayer);

  return (
    <div ref={forwardedRef}>
      {/* No transform here (nor an entrance animation): a transform on an
          ancestor becomes the containing block for `position: fixed`, which
          would shrink the big view to this section. */}
      <section className="mx-auto flex max-w-[80rem] flex-col items-center px-4 py-16 sm:px-6 sm:py-20">
        {/*
         * All players are laid out as one always-visible segmented control
         * instead of a dropdown — viewers didn't notice the old closed
         * <ModernSelect> and stayed stuck on player 1 even when it didn't
         * work for them. With three options there's room to show them all.
         */}
        {/* Admin only: where this movie's / episode's subtitle and Bulgarian audio come from. */}
        {vidsrcRef && (
          <>
            <AdminSubtitleNote
              kind={vidsrcRef.kind}
              tmdbId={vidsrcRef.tmdbId}
              season={vidsrcRef.kind === "tv" ? vidsrcRef.season : undefined}
              episode={vidsrcRef.kind === "tv" ? vidsrcRef.episode : undefined}
            />
            <AdminBgAudioNote
              kind={vidsrcRef.kind}
              tmdbId={vidsrcRef.tmdbId}
              season={vidsrcRef.kind === "tv" ? vidsrcRef.season : undefined}
              episode={vidsrcRef.kind === "tv" ? vidsrcRef.episode : undefined}
            />
          </>
        )}

        {/* No Bulgarian subtitle of ours for this movie / episode: let viewers ask for one. */}
        {vidsrcRef && subtitlesMissing && (
          <SubtitleRequest
            kind={vidsrcRef.kind}
            tmdbId={vidsrcRef.tmdbId}
            season={vidsrcRef.kind === "tv" ? vidsrcRef.season : undefined}
            episode={vidsrcRef.kind === "tv" ? vidsrcRef.episode : undefined}
            onReady={() => setSubtitleRecheck((n) => n + 1)}
          />
        )}

        {videoUrl && vidsrcRef && playerOrder.length > 1 && (
          // Up to 6 players: title on the left, buttons on the right. More
          // (up to 8: 2 БГ аудио + 6 embeds) don't fit next to the title, so
          // the title goes on top and the buttons get the full width — one
          // even row on desktop, two rows of four on tablets.
          <div
            className={`mb-4 flex w-full max-w-[80rem] flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 backdrop-blur-md sm:p-4 ${
              manyPlayers ? "" : "sm:flex-row sm:items-center sm:justify-between"
            }`}
          >
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white">
                <MonitorPlay size={20} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white sm:text-base">
                  {t("player.choose")}
                </p>
                <p className="text-xs text-white/60 sm:text-sm">
                  {t("player.hint")}
                </p>
                {/* Subtitle timing: our overlay players have a Sync control; embedded ones don't, so switching player is the other way out. */}
                <p className="mt-1 flex items-start gap-1.5 text-xs text-amber-200/80 sm:text-sm">
                  <SlidersHorizontal size={14} className="mt-0.5 shrink-0" aria-hidden />
                  <span>{t("player.syncHint")}</span>
                </p>
              </div>
            </div>

            <div
              role="radiogroup"
              aria-label={t("player.choose")}
              className={`grid gap-x-2 gap-y-12 pt-10 ${
                manyPlayers
                  ? "grid-cols-3 sm:grid-cols-4 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none"
                  : `sm:flex sm:shrink-0 ${playerOrder.length === 4 ? "grid-cols-2" : "grid-cols-3"}`
              }`}
            >
              {playerOrder.map((provider, index) => {
                const isActive = provider === activePlayer;
                const subtitlesMode = subtitlesModeFor(provider);
                const hasBgSubtitles =
                  hasOwnSubtitles &&
                  (provider === 3 ||
                    provider === 4 ||
                    provider === 5 ||
                    provider === 6 ||
                    provider === OWN_MEDIA_PLAYER ||
                    (provider === 1 && vidsrcUsesOurSubs) ||
                    (provider === 2 && vidfastUsesOurSubs));
                return (
                  <button
                    key={provider}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    title={hasBgSubtitles ? t("player.bgSubtitles") : undefined}
                    onClick={() => {
                      userChangedPlayerRef.current = true;
                      if (provider !== activePlayer) {
                        track("player_switched", { from: activePlayer, to: provider, playing: hasStarted, bg_audio: BG_AUDIO_PLAYERS.has(provider) });
                      }
                      setAutoSwitchedFrom(null);
                      setActivePlayer(provider);
                    }}
                    className={`relative flex cursor-pointer items-center justify-center gap-1.5 rounded-full border px-3 py-2.5 text-xs font-semibold whitespace-nowrap transition-all duration-200 sm:px-5 sm:text-sm ${
                      manyPlayers ? "" : "sm:min-w-[8.5rem]"
                    } ${
                      isActive
                        ? "border-transparent bg-white text-neutral-900 shadow-[0_4px_24px_-4px_rgba(255,255,255,0.55)]"
                        : "border-white/20 bg-white/5 text-white/85 hover:-translate-y-0.5 hover:border-white/40 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {t("player.player")} {index + 1}
                    {hasBgSubtitles && (
                      <Captions
                        size={16}
                        aria-label={t("player.bgSubtitles")}
                        className={isActive ? "text-emerald-600" : "text-emerald-400"}
                      />
                    )}
                    {BG_AUDIO_PLAYERS.has(provider) && (
                      <AudioLines
                        size={16}
                        aria-label={t("player.bgAudio")}
                        className={isActive ? "text-sky-600" : "text-sky-300"}
                      />
                    )}
                    {(subtitlesMode || SANDBOXED_PLAYERS.has(provider) || BG_AUDIO_PLAYERS.has(provider) || provider === BEST_QUALITY_PLAYER) && (
                      // Small tags stacked on the button's top edge — "no
                      // ads" first, how the subtitles work under it — so the
                      // button itself stays the same size as the others.
                      // One line each; the buttons are a bit wider (sm up)
                      // so the subtitles one fits over its own button.
                      <span className="pointer-events-none absolute bottom-[calc(100%-0.5rem)] left-1/2 flex -translate-x-1/2 flex-col items-center gap-0.5">
                        {BG_AUDIO_PLAYERS.has(provider) && (
                          <span className="flex items-center gap-0.5 rounded-full bg-sky-400 px-1.5 py-px text-[0.5625rem] leading-tight font-bold tracking-wide whitespace-nowrap text-neutral-950 uppercase shadow-[0_2px_8px_rgba(56,189,248,0.45)]">
                            <AudioLines size={10} />
                            {t("player.bgAudio")}
                          </span>
                        )}
                        {provider === BEST_QUALITY_PLAYER && (
                          <span className="flex items-center gap-0.5 rounded-full bg-violet-300 px-1.5 py-px text-[0.5625rem] leading-tight font-bold tracking-wide whitespace-nowrap text-neutral-950 uppercase shadow-[0_2px_8px_rgba(196,181,253,0.45)]">
                            <Star size={10} className="fill-current" />
                            {t("player.bestQuality")}
                          </span>
                        )}
                        {SANDBOXED_PLAYERS.has(provider) && (
                          <span className="flex items-center gap-0.5 rounded-full bg-emerald-400 px-1.5 py-px text-[0.5625rem] leading-tight font-bold tracking-wide whitespace-nowrap text-neutral-950 uppercase shadow-[0_2px_8px_rgba(16,185,129,0.45)]">
                            <ShieldCheck size={10} />
                            {t("player.noAds")}
                          </span>
                        )}
                        {subtitlesMode && (
                          <span className="rounded-full bg-[#ca8a04] px-2 py-px text-[0.625rem] leading-tight font-bold whitespace-nowrap text-white shadow-[0_2px_8px_rgba(202,138,4,0.5)] [text-shadow:0_1px_1px_rgba(0,0,0,0.35)] sm:text-[0.6875rem]">
                            {t(SUBTITLES_MODE_LABEL[subtitlesMode])}
                          </span>
                        )}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {videoUrl && isSandboxed && (
          <NoAdsBanner key={activeSrc} />
        )}

        {(() => {
          const playerBody = (
            <>
              {isFrameLoading && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-black">
                  <Spinner size={44} />
                </div>
              )}

              <iframe
                key={activeSrc}
                className={
                  activePlayer === 2
                    ? "absolute top-0 left-0 origin-top-left border-0"
                    : "h-full w-full border-0"
                }
                style={
                  activePlayer === 2
                    ? {
                        width: `${100 / VIDFAST_UI_SCALE}%`,
                        height: `${100 / VIDFAST_UI_SCALE}%`,
                        transform: `scale(${VIDFAST_UI_SCALE})`,
                      }
                    : undefined
                }
                ref={frameRef}
                src={activeSrc}
                title={
                  title
                    ? `${title} player`
                    : "Video player"
                }
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                sandbox={isSandboxed ? PLAYER_SANDBOX : undefined}
                referrerPolicy={activePlayer === BG_AUDIO_PLAYER_2 ? "no-referrer" : undefined}
                scrolling="no"
                onLoad={() =>
                  setIsFrameLoading(false)
                }
              />

              {autoSwitchedFrom !== null &&
                activePlayer === VIDLINK_FALLBACK_PLAYER && (
                  <AutoSwitchNotice
                    from={playerOrder.indexOf(autoSwitchedFrom) + 1}
                    to={playerOrder.indexOf(activePlayer) + 1}
                  />
                )}

              {resumeSeconds !== null &&
                autoSwitchedFrom === null &&
                !RESUMABLE_PLAYERS.has(activePlayer) && (
                  <ResumeManualHint key={activeSrc} seconds={resumeSeconds} />
                )}
              {((activePlayer === 5 && player5Url) ||
                (activePlayer === 4 && player4Url)) && (
                // Keyed so it shows again for each new title/episode — but
                // not on activeSrc alone, the <iframe> above already is.
                <ManualSubtitlesHint
                  key={`hint:${activeSrc}`}
                  variant={activePlayer === 5 ? "embedmaster" : "vidlink"}
                />
              )}

              {/*
               * CINESRC_OVERLAY_PARKED — CineSrc (provider 3) used to get
               * <SubtitleOverlay> (our own subtitle layer + toggle/download/
               * info cluster + our fullscreen button) on top of its iframe,
               * synced through its `cinesrc:timeupdate` messages (see
               * lib/player-telemetry.ts, still in place). Taken off
               * 2026-10-11 in favour of the player's own subtitles (see
               * toCinesrcUrl). To bring it back:
               * 1. render condition below:
               *      subtitleUrl &&
               *        (activePlayer === 3 ||
               *          (activePlayer === 2 && vidfastUsesOurSubs))
               * 2. fullscreen handler above, `overlayIsOnActivePlayer`:
               *      hasOwnSubtitles &&
               *        (activePlayer === 3 ||
               *          (activePlayer === 2 && vidfastUsesOurSubs))
               * 3. drop `subtitles`/`subtitlelang` from toCinesrcUrl (else its
               *    own Bulgarian track shows under ours).
               * subtitle-overlay.tsx still has CineSrc's fullscreen-button
               * offset (`activePlayer === 3 ? 3 : 0`), untouched.
               */}
              {subtitleUrl &&
                activePlayer === 2 &&
                vidfastUsesOurSubs && (
                <SubtitleOverlay
                  subtitleUrl={subtitleUrl}
                  active={hasStarted}
                  activePlayer={activePlayer}
                  isFullscreen={isRealFullscreen || isBigView}
                  onToggleFullscreen={toggleFullscreen}
                  playerLabel={playerOrder.indexOf(activePlayer) + 1}
                />
              )}
            </>
          );

          /**
           * The same element in both modes, just restyled for the big view —
           * it used to be portalled to <body> instead, which remounted the
           * iframe and reloaded the provider's player on every switch (and on
           * iPhone, where autoplay with sound is blocked, left it stopped).
           */
          return (
            <div className="relative w-full sm:max-w-[80rem]">
              {/* Ambient light: the picture's own colours spilling softly
                  around the frame (and the title's accent, TitleAccent).
                  Static — the embeds are cross-origin, so their live frames
                  can't be read. */}
              {!isBigView && poster && (
                <div
                  aria-hidden
                  className={`pointer-events-none absolute -inset-x-[5%] -inset-y-[10%] hidden transition-opacity duration-700 [transform:translateZ(0)] sm:block opacity-55`}
                >
                  <div className="absolute inset-[8%] [filter:blur(64px)_saturate(1.5)]">
                    <FadeInImage src={poster} alt="" loading="lazy" sizes="40vw" className="object-cover" />
                  </div>
                  <div className="accent-player-glow absolute inset-0" />
                </div>
              )}
            <div
              ref={containerRef}
              className={
                isBigView
                  ? "animate-big-view-in fixed inset-0 z-[100] overflow-hidden bg-black"
                  : // On phones it runs edge to edge, past the section's
                    // px-4, for a bigger picture and bigger provider
                    // controls; from sm up it's the rounded card again.
                    "relative -mx-4 aspect-video w-[calc(100%+2rem)] max-w-none overflow-hidden bg-black shadow-[0_20px_60px_rgba(0,0,0,0.55),0_0_0_1px_rgba(255,255,255,0.06)] sm:mx-0 sm:w-full sm:max-w-[80rem] sm:rounded-2xl"
              }
            >
              {videoUrl ? (
                hasStarted ? (
                  playerBody
                ) : (
              <>
              <button
                type="button"
                onClick={() =>
                  setHasStarted(true)
                }
                aria-label={t(
                  "player.play"
                )}
                className="group absolute inset-0 flex cursor-pointer items-center justify-center overflow-hidden"
              >
                {poster && (
                  <FadeInImage
                    src={poster}
                    alt=""
                    // Far below the fold — loads as the viewer scrolls near it.
                    loading="lazy"
                    sizes="(min-width: 1280px) 80rem, 100vw"
                    className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                  />
                )}

                <div className="absolute inset-0 bg-black/50 transition-colors duration-300 ease-out group-hover:bg-black/35" />

                <span className="absolute h-20 w-20 rounded-full bg-white/20 opacity-0 blur-xl transition-opacity duration-300 group-hover:opacity-100 sm:h-24 sm:w-24" />

                <span className="relative flex h-16 w-16 items-center justify-center rounded-full border border-white/40 bg-white/10 text-white shadow-[0_8px_28px_rgba(0,0,0,0.55)] backdrop-blur-md transition-all duration-300 ease-out group-hover:scale-110 group-hover:border-white/70 group-hover:bg-white/20 sm:h-20 sm:w-20">
                  <Play
                    size={28}
                    className="ml-1 fill-current sm:size-8"
                  />
                </span>
              </button>

              {resumeSeconds !== null && (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-center justify-between gap-3 bg-gradient-to-t from-black/80 to-transparent px-3 pt-10 pb-3 sm:px-5 sm:pb-4">
                  <p className="flex min-w-0 items-center gap-2 text-sm font-semibold text-white sm:text-base">
                    <History size={18} className="shrink-0 text-sky-400" />
                    {t("player.resumeFrom", { time: formatPlaybackTime(resumeSeconds) })}
                  </p>
                  <button
                    type="button"
                    onClick={handleStartOver}
                    className="pointer-events-auto flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-white/25 bg-black/50 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md transition-colors hover:bg-white/15 sm:text-sm"
                  >
                    <RotateCcw size={14} />
                    {t("player.startOver")}
                  </button>
                </div>
              )}
              </>
            )
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-sm text-white/40">
              {t(
                "player.pickEpisode"
              )}
            </div>
          )}
            </div>
            </div>
          );
        })()}

        {videoUrl && activePlayer === BEST_QUALITY_PLAYER && player5Url && !isBigView && <ServerTip />}

        {videoUrl && (
          <AdblockPrompt />
        )}
      </section>
    </div>
  );
});