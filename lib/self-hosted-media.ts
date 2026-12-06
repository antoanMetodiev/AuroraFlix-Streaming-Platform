/**
 * Our own licensed media, stored privately in S3-compatible storage — TEST
 * (2026-12-06): one movie in Blomp, played only for the admin
 * (components/movies/details/admin-self-hosted-test.tsx). Files are private;
 * /api/admin/self-hosted hands out a link that expires.
 *
 * Env (secrets, never in code): BLOMP_S3_ACCESS_KEY_ID, BLOMP_S3_SECRET_ACCESS_KEY,
 * BLOMP_S3_BUCKET. Endpoint and region are Blomp's public S3 details.
 */

export const BLOMP_S3_HOST = "storage.blomp.com";
export const BLOMP_S3_REGION = "us-east-1";

/** How long a handed-out link works: one long film plus pauses. */
export const SELF_HOSTED_LINK_SECONDS = 6 * 60 * 60;

/** TMDB movie id → object key in the bucket. */
export const SELF_HOSTED_MOVIES: Readonly<Record<string, string>> = {
  // The Hunt (2020): 1080p BluRay x264, DUAL audio (BG + EN), MKV.
  "514847": "movies/The.Hunt.2020.1080p.BluRay.x264.DUAL-SlzD.mkv",
};

export function selfHostedObject(tmdbId: string): string | null {
  return Object.hasOwn(SELF_HOSTED_MOVIES, tmdbId) ? SELF_HOSTED_MOVIES[tmdbId] : null;
}

export type SelfHostedConfig = { accessKeyId: string; secretAccessKey: string; bucket: string };

export function selfHostedConfig(env: Record<string, string | undefined> = process.env): SelfHostedConfig | null {
  const accessKeyId = env.BLOMP_S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.BLOMP_S3_SECRET_ACCESS_KEY?.trim();
  const bucket = env.BLOMP_S3_BUCKET?.trim();
  return accessKeyId && secretAccessKey && bucket ? { accessKeyId, secretAccessKey, bucket } : null;
}
