/**
 * Presigned S3 links for our own media (test with Blomp, 2026-12-06).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { amzDate, presignGetUrl, presignSignature, s3Encode } from "./s3-presign.ts";
import { SELF_HOSTED_LINK_SECONDS, selfHostedConfig, selfHostedObject } from "./self-hosted-media.ts";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

// AWS's own example: "Authenticating Requests: Using Query Parameters (AWS
// Signature Version 4)", GET examplebucket/test.txt, 2013-05-24, 86400 s.
const AWS_EXAMPLE = {
  host: "examplebucket.s3.amazonaws.com",
  path: "/test.txt",
  region: "us-east-1",
  accessKeyId: "AKIAIOSFODNN7EXAMPLE",
  secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
  expiresIn: 86400,
  now: new Date("2013-05-24T00:00:00Z"),
};

describe("S3 presigned GET (SigV4)", () => {
  it("matches AWS's published example signature", async () => {
    const { signature, query } = await presignSignature(AWS_EXAMPLE);
    assert.equal(signature, "aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404");
    assert.equal(
      query,
      "X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request&X-Amz-Date=20130524T000000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host",
    );
  });

  it("builds the full URL, path-style, with every segment encoded", async () => {
    const url = await presignGetUrl({ ...AWS_EXAMPLE, host: "storage.blomp.com", path: "/my-bucket/movies/The Hunt (2020).mkv" });
    const parsed = new URL(url);
    assert.equal(parsed.host, "storage.blomp.com");
    assert.equal(parsed.pathname, "/my-bucket/movies/The%20Hunt%20%282020%29.mkv");
    assert.match(parsed.searchParams.get("X-Amz-Signature") ?? "", /^[0-9a-f]{64}$/);
    assert.equal(parsed.searchParams.get("X-Amz-Expires"), "86400");
  });

  it("caps the lifetime at S3's 7 days and never goes below 1 s", async () => {
    const long = await presignSignature({ ...AWS_EXAMPLE, expiresIn: 30 * 86400 });
    assert.match(long.query, /X-Amz-Expires=604800/);
    const short = await presignSignature({ ...AWS_EXAMPLE, expiresIn: 0 });
    assert.match(short.query, /X-Amz-Expires=1&/);
  });

  it("encodes like S3 and dates like S3", () => {
    assert.equal(s3Encode("a b!'()*~"), "a%20b%21%27%28%29%2A~");
    assert.equal(amzDate(new Date("2026-12-06T21:05:09.123Z")), "20261206T210509Z");
  });
});

describe("self-hosted media (test)", () => {
  it("knows The Hunt and nothing else", () => {
    assert.equal(selfHostedObject("514847"), "movies/The.Hunt.2020.1080p.BluRay.x264.DUAL-SlzD.mkv");
    assert.equal(selfHostedObject("27205"), null);
    assert.equal(selfHostedObject("toString"), null);
  });

  it("needs all three secrets from the environment", () => {
    assert.equal(selfHostedConfig({}), null);
    assert.equal(selfHostedConfig({ BLOMP_S3_ACCESS_KEY_ID: "a", BLOMP_S3_SECRET_ACCESS_KEY: "b" }), null);
    assert.deepEqual(selfHostedConfig({ BLOMP_S3_ACCESS_KEY_ID: " a ", BLOMP_S3_SECRET_ACCESS_KEY: "b", BLOMP_S3_BUCKET: "c" }), {
      accessKeyId: "a",
      secretAccessKey: "b",
      bucket: "c",
    });
  });

  it("a link lasts a long film", () => {
    assert.ok(SELF_HOSTED_LINK_SECONDS >= 4 * 3600 && SELF_HOSTED_LINK_SECONDS <= 604800);
  });

  it("the route checks the admin before anything else and is never cached", () => {
    const route = read("app/api/admin/self-hosted/route.ts");
    const get = route.slice(route.indexOf("export async function GET"));
    assert.ok(get.indexOf("isAdminRequest") < get.indexOf("selfHostedObject"));
    assert.match(route, /"Cache-Control": "no-store"/);
  });

  it("the player renders only for the admin and only for listed movies", () => {
    const ui = read("components/movies/details/admin-self-hosted-test.tsx");
    assert.match(ui, /if \(!isAdmin \|\| !selfHostedObject\(tmdbId\)\) return null;/);
    assert.ok(read("components/movies/details/player-section.tsx").includes('{vidsrcRef.kind === "movie" && <AdminSelfHostedTest key={vidsrcRef.tmdbId} tmdbId={vidsrcRef.tmdbId} />}'));
  });

  it("no storage secret is written in code", () => {
    for (const file of ["lib/self-hosted-media.ts", "app/api/admin/self-hosted/route.ts", "components/movies/details/admin-self-hosted-test.tsx"]) {
      assert.doesNotMatch(read(file), /BLOMP_S3_(ACCESS_KEY_ID|SECRET_ACCESS_KEY|BUCKET)\s*[=:]\s*["']/);
    }
  });
});
