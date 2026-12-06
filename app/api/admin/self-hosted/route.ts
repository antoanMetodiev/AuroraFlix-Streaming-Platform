import { forbidden, isAdminRequest } from "@/lib/admin";
import { presignGetUrl } from "@/lib/s3-presign";
import { BLOMP_S3_HOST, BLOMP_S3_REGION, SELF_HOSTED_LINK_SECONDS, selfHostedConfig, selfHostedObject } from "@/lib/self-hosted-media";

export type SelfHostedLink = { url: string; file: string; expiresAt: string };

// Admin only (test): a link that expires to our own copy of a movie in
// Blomp. ?tmdbId=… → 200 SelfHostedLink | 404 (no file) | 503 (no keys).
export async function GET(request: Request) {
  if (!(await isAdminRequest(request))) return forbidden();
  const tmdbId = new URL(request.url).searchParams.get("tmdbId") ?? "";
  const object = /^\d+$/.test(tmdbId) ? selfHostedObject(tmdbId) : null;
  const headers = { "Cache-Control": "no-store" };
  if (!object) return Response.json({ error: "no file" }, { status: 404, headers });
  const config = selfHostedConfig();
  if (!config) return Response.json({ error: "storage keys not configured" }, { status: 503, headers });

  const now = new Date();
  const url = await presignGetUrl({
    host: BLOMP_S3_HOST,
    path: `/${config.bucket}/${object}`,
    region: BLOMP_S3_REGION,
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    expiresIn: SELF_HOSTED_LINK_SECONDS,
    now,
  });
  const body: SelfHostedLink = {
    url,
    file: object.split("/").pop() ?? object,
    expiresAt: new Date(now.getTime() + SELF_HOSTED_LINK_SECONDS * 1000).toISOString(),
  };
  return Response.json(body, { headers });
}
