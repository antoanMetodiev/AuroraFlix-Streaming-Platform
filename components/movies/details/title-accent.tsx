"use client";

import { useEffect } from "react";

/**
 * Gives a title's details page its own accent colour, taken from its poster:
 * the poster's most prominent vivid hue, lifted to a brightness that reads on
 * black. Written to --title-accent / --title-tint (registered <color>
 * properties, see globals.css) and dropped again on leaving the page.
 *
 * Only on the few elements that use it (ACCENT_CLASSES), through a <style> of
 * its own, never on <html>: a custom property changed on <html> makes the
 * browser recompute every element of the page (Tailwind puts many custom
 * properties on each), 150–400 ms on a desktop, and with the fade that was
 * every frame for 900 ms. The page froze for seconds on phones right when
 * people start to tap (INP 400+ ms on details). This way it costs ~9 ms.
 *
 * Everything that uses it falls back to white, so a poster that fails to load
 * or has no real colour (black & white, all grey) just keeps today's look.
 */
export const ACCENT_CLASSES = [
  "accent-poster-glow",
  "accent-cta-glow",
  "accent-chip",
  "accent-bar",
  "accent-nav-line",
  "accent-banner-wash",
  "accent-page-tint",
  "accent-player-glow",
];

export function accentStyle(accent: string) {
  return `${ACCENT_CLASSES.map((name) => `.${name}`).join(",")}{--title-accent:${accent};--title-tint:${accent}}`;
}

/** Runs fn once the browser is idle (or after `timeout` ms at the latest). */
function whenIdle(fn: () => void, timeout = 2000): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(fn, { timeout });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(fn, 200);
  return () => window.clearTimeout(id);
}

/**
 * The poster, already shrunk to the sample size and decoded off the main
 * thread (createImageBitmap with resize). drawImage() on a plain <img> decoded
 * the whole poster on the main thread right in the onload handler: ~57 ms in
 * the middle of the page loading (measured 2026-12-06).
 */
async function loadSample(url: string): Promise<CanvasImageSource> {
  const image = new Image();
  // TMDB's image CDN sends Access-Control-Allow-Origin: *, so the canvas stays readable.
  image.crossOrigin = "anonymous";
  image.decoding = "async";
  image.src = url;
  await image.decode();
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(image, { resizeWidth: SAMPLE_WIDTH, resizeHeight: SAMPLE_HEIGHT, resizeQuality: "low" });
    } catch {
      // Older Safari: no resize options — the decoded <img> still works.
    }
  }
  return image;
}

export function TitleAccent({ posterURL }: { posterURL: string | null }) {
  useEffect(() => {
    if (!posterURL) return;
    let cancelled = false;
    const style = document.createElement("style");
    // Not urgent (it only tints a few elements): after the page has loaded
    // and hydrated, when the browser has nothing better to do.
    const cancelIdle = whenIdle(() => {
      loadSample(posterURL)
        .then((sample) => {
          if (cancelled) return;
          const accent = pickAccent(sample);
          if (!accent) return;
          style.textContent = accentStyle(accent);
          document.head.appendChild(style);
        })
        .catch(() => {});
    });
    return () => {
      cancelled = true;
      cancelIdle();
      style.remove();
    };
  }, [posterURL]);

  return null;
}

const HUE_BUCKETS = 18;
const SAMPLE_WIDTH = 24;
const SAMPLE_HEIGHT = 36;

function pickAccent(image: CanvasImageSource): string | null {
  const width = SAMPLE_WIDTH;
  const height = SAMPLE_HEIGHT;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  let data: Uint8ClampedArray;
  try {
    context.drawImage(image, 0, 0, width, height);
    data = context.getImageData(0, 0, width, height).data;
  } catch {
    return null; // tainted canvas — no CORS after all
  }

  // Hue histogram weighted by how colourful each pixel is, so a big grey sky
  // loses to a smaller patch of real colour.
  const weight = new Array<number>(HUE_BUCKETS).fill(0);
  const sumSin = new Array<number>(HUE_BUCKETS).fill(0);
  const sumCos = new Array<number>(HUE_BUCKETS).fill(0);
  for (let i = 0; i < data.length; i += 4) {
    const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
    if (s < 0.25 || l < 0.12 || l > 0.9) continue;
    const w = s * (1 - Math.abs(l - 0.5));
    const bucket = Math.min(HUE_BUCKETS - 1, Math.floor((h / 360) * HUE_BUCKETS));
    weight[bucket] += w;
    sumSin[bucket] += Math.sin((h * Math.PI) / 180) * w;
    sumCos[bucket] += Math.cos((h * Math.PI) / 180) * w;
  }

  let best = 0;
  for (let b = 1; b < HUE_BUCKETS; b++) if (weight[b] > weight[best]) best = b;
  // Too little colour on the whole poster to call it anything.
  if (weight[best] < (width * height) * 0.02) return null;

  const hue = ((Math.atan2(sumSin[best], sumCos[best]) * 180) / Math.PI + 360) % 360;
  return `hsl(${Math.round(hue)} 80% 62%)`;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return [h, s, l];
}
