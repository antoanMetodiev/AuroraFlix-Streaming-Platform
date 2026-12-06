/**
 * Our own licensed media, stored privately in Blomp (S3-compatible), since
 * 2026-12-06. The owner uploads a file with the movie's TMDB id in its
 * name or folder, and the site finds it by itself:
 *
 *   movies-514847-The.Hunt.2020.1080p.mkv        (anywhere in the bucket)
 *   movies/514847/The.Hunt.2020.1080p.mkv        (a folder named after the id)
 *
 * The bucket is listed every few minutes (ListObjectsV2, read-only key) and
 * kept in memory; /api/own-media/{tmdbId} hands out a link that expires
 * (lib/s3-presign.ts) and the player shows it as player 1 (БГ аудио), through
 * public/bg-player.html — on the site and in the app alike.
 *
 * Env (secrets, never in code): BLOMP_S3_ACCESS_KEY_ID, BLOMP_S3_SECRET_ACCESS_KEY,
 * BLOMP_S3_BUCKET. Only the VM has them: on the Worker fallback there's simply
 * no own player.
 */
import { presignGetUrl } from "./s3-presign.ts";

export const BLOMP_S3_HOST = "storage.blomp.com";
export const BLOMP_S3_REGION = "us-east-1";

/** How long a handed-out link works: one long film plus pauses. */
export const SELF_HOSTED_LINK_SECONDS = 6 * 60 * 60;

/** How often the bucket is listed again (a new upload shows up within this). */
export const OWN_MEDIA_REFRESH_MS = 5 * 60_000;
/** After a failed listing, try again sooner. */
const RETRY_MS = 60_000;

const VIDEO_FILE = /\.(mkv|mp4|m4v|webm|mov)$/i;

export type SelfHostedConfig = { accessKeyId: string; secretAccessKey: string; bucket: string };

export function selfHostedConfig(env: Record<string, string | undefined> = process.env): SelfHostedConfig | null {
  const accessKeyId = env.BLOMP_S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.BLOMP_S3_SECRET_ACCESS_KEY?.trim();
  const bucket = env.BLOMP_S3_BUCKET?.trim();
  return accessKeyId && secretAccessKey && bucket ? { accessKeyId, secretAccessKey, bucket } : null;
}

/** The movie's TMDB id a bucket key stands for, or null (not a video, no id). */
export function movieIdFromKey(key: string): string | null {
  if (!VIDEO_FILE.test(key)) return null;
  const name = key.slice(key.lastIndexOf("/") + 1);
  const inName = /^movies?-(\d+)-/i.exec(name);
  if (inName) return String(Number(inName[1]));
  const inFolder = /(?:^|\/)movies?\/(\d+)\/[^/]+$/i.exec(key);
  return inFolder ? String(Number(inFolder[1])) : null;
}

export type BucketObject = { key: string; size: number; lastModified: string };

function xmlText(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
}

/** One ListObjectsV2 answer: its objects and the token for the next page. */
export function parseListObjects(xml: string): { objects: BucketObject[]; nextToken: string | null } {
  const objects: BucketObject[] = [];
  for (const [, body] of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
    const key = /<Key>([\s\S]*?)<\/Key>/.exec(body)?.[1];
    if (key === undefined) continue;
    objects.push({
      key: xmlText(key),
      size: Number(/<Size>(\d+)<\/Size>/.exec(body)?.[1] ?? 0),
      lastModified: /<LastModified>([^<]*)<\/LastModified>/.exec(body)?.[1] ?? "",
    });
  }
  const truncated = /<IsTruncated>true<\/IsTruncated>/.test(xml);
  const token = /<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml)?.[1];
  return { objects, nextToken: truncated && token ? xmlText(token) : null };
}

/** TMDB id → the file to play: the newest upload when there are several (a better copy replaces the old one). */
export function buildIndex(objects: readonly BucketObject[]): Map<string, string> {
  const best = new Map<string, BucketObject>();
  for (const object of objects) {
    if (object.size <= 0) continue;
    const id = movieIdFromKey(object.key);
    if (!id) continue;
    const current = best.get(id);
    if (!current || object.lastModified > current.lastModified) best.set(id, object);
  }
  return new Map([...best].map(([id, object]) => [id, object.key]));
}

/** Every object in the bucket (all pages). Throws on any error. */
export async function listBucket(config: SelfHostedConfig, fetchImpl: typeof fetch = fetch): Promise<BucketObject[]> {
  const objects: BucketObject[] = [];
  let token: string | null = null;
  for (let page = 0; page < 50; page++) {
    const url = await presignGetUrl({
      host: BLOMP_S3_HOST,
      path: `/${config.bucket}`,
      region: BLOMP_S3_REGION,
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      expiresIn: 300,
      query: { "list-type": "2", "max-keys": "1000", ...(token ? { "continuation-token": token } : {}) },
    });
    const response = await fetchImpl(url, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error(`Blomp list: HTTP ${response.status}`);
    const parsed = parseListObjects(await response.text());
    objects.push(...parsed.objects);
    token = parsed.nextToken;
    if (!token) break;
  }
  return objects;
}

type IndexState = { index: Map<string, string>; refreshAt: number; loading: Promise<void> | null; generation: number };
const state: IndexState = { index: new Map(), refreshAt: 0, loading: null, generation: 0 };

/** For tests. */
export function resetOwnMediaIndex() {
  state.index = new Map();
  state.refreshAt = 0;
  state.loading = null;
  state.generation++;
}

async function currentIndex(config: SelfHostedConfig, fetchImpl: typeof fetch, now: number): Promise<Map<string, string>> {
  if (now >= state.refreshAt && !state.loading) {
    const generation = state.generation;
    const loading: Promise<void> = listBucket(config, fetchImpl)
      .then((objects) => {
        if (generation !== state.generation) return;
        state.index = buildIndex(objects);
        state.refreshAt = now + OWN_MEDIA_REFRESH_MS;
      })
      .catch(() => {
        // Keep what we had; try again soon.
        if (generation === state.generation) state.refreshAt = now + RETRY_MS;
      })
      .finally(() => {
        if (state.loading === loading) state.loading = null;
      });
    state.loading = loading;
  }
  // The very first listing is waited for; later ones refresh in the background.
  if (state.loading && state.index.size === 0) await state.loading;
  return state.index;
}

export type OwnMediaLink = { url: string; expiresAt: string };

/** A link that expires to our own copy of the movie, or null (none, or no keys). */
export async function ownMediaLink(
  tmdbId: string,
  options: { env?: Record<string, string | undefined>; fetchImpl?: typeof fetch; now?: Date } = {},
): Promise<OwnMediaLink | null> {
  if (!/^\d+$/.test(tmdbId)) return null;
  const config = selfHostedConfig(options.env);
  if (!config) return null;
  const now = options.now ?? new Date();
  const key = (await currentIndex(config, options.fetchImpl ?? fetch, now.getTime())).get(String(Number(tmdbId)));
  if (!key) return null;
  const url = await presignGetUrl({
    host: BLOMP_S3_HOST,
    path: `/${config.bucket}/${key}`,
    region: BLOMP_S3_REGION,
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    expiresIn: SELF_HOSTED_LINK_SECONDS,
    now,
  });
  return { url, expiresAt: new Date(now.getTime() + SELF_HOSTED_LINK_SECONDS * 1000).toISOString() };
}

/** Our player page for a direct file (public/bg-player.html, `file` mode). Links go in the fragment. */
export function ownPlayerUrl(fileUrl: string, options: { subtitleUrl?: string; title?: string; startAt?: string } = {}): string {
  const fragment = new URLSearchParams({ file: fileUrl });
  if (options.subtitleUrl) fragment.set("sub", options.subtitleUrl);
  if (options.title) fragment.set("title", options.title);
  if (options.startAt) fragment.set("start", options.startAt);
  return `/bg-player.html#${fragment.toString()}`;
}
