/**
 * S3 presigned GET URLs (AWS Signature V4, query-string auth) with Web Crypto
 * only, so it runs on the VM's Node and in the Worker alike. Used for our own
 * licensed media in S3-compatible storage (first test: Blomp, 2026-12-06):
 * the files stay private, the player gets a link that expires.
 *
 * Checked against AWS's published example (lib/s3-presign.test.ts).
 */

const encoder = new TextEncoder();

async function hmac(key: ArrayBuffer | Uint8Array, data: string): Promise<ArrayBuffer> {
  const cryptoKey = await crypto.subtle.importKey("raw", key as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(data));
}

async function sha256Hex(data: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", encoder.encode(data)));
}

function hex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** RFC 3986 encoding as S3 wants it (encodeURIComponent leaves !'()* alone). */
export function s3Encode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** "20130524T000000Z" */
export function amzDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export type PresignInput = {
  /** e.g. "storage.blomp.com" or "examplebucket.s3.amazonaws.com" */
  host: string;
  /** The object path as sent, unencoded, starting with "/": "/bucket/key" (path-style) or "/key". */
  path: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Seconds the link works, 1–604800 (7 days). */
  expiresIn: number;
  /** Extra query parameters, signed with the rest (e.g. ListObjectsV2: {"list-type": "2"}). */
  query?: Record<string, string>;
  now?: Date;
};

/** The signature alone: for the test against AWS's example. */
export async function presignSignature(input: PresignInput): Promise<{ query: string; signature: string }> {
  const now = input.now ?? new Date();
  const stamp = amzDate(now);
  const day = stamp.slice(0, 8);
  const scope = `${day}/${input.region}/s3/aws4_request`;
  const canonicalUri = input.path.split("/").map(s3Encode).join("/");
  const params: [string, string][] = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${input.accessKeyId}/${scope}`],
    ["X-Amz-Date", stamp],
    ["X-Amz-Expires", String(Math.max(1, Math.min(604800, Math.floor(input.expiresIn))))],
    ["X-Amz-SignedHeaders", "host"],
    ...Object.entries(input.query ?? {}),
  ];
  // Sorted by encoded name (then value), as SigV4 wants: not by the whole
  // "k=v" string, where "=" would sort after "-".
  const query = params
    .map(([k, v]) => [s3Encode(k), s3Encode(v)] as const)
    .sort(([ak, av], [bk, bv]) => (ak < bk ? -1 : ak > bk ? 1 : av < bv ? -1 : av > bv ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  const canonicalRequest = ["GET", canonicalUri, query, `host:${input.host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", stamp, scope, await sha256Hex(canonicalRequest)].join("\n");
  let key: ArrayBuffer = await hmac(encoder.encode(`AWS4${input.secretAccessKey}`), day);
  for (const part of [input.region, "s3", "aws4_request"]) key = await hmac(key, part);
  const signature = hex(await hmac(key, stringToSign));
  return { query, signature };
}

/** A full presigned GET URL (https). */
export async function presignGetUrl(input: PresignInput): Promise<string> {
  const { query, signature } = await presignSignature(input);
  const canonicalUri = input.path.split("/").map(s3Encode).join("/");
  return `https://${input.host}${canonicalUri}?${query}&X-Amz-Signature=${signature}`;
}
