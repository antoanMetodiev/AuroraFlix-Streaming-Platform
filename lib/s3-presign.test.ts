/**
 * Presigned S3 links for our own media (test with Blomp, 2026-12-06).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { amzDate, presignGetUrl, presignSignature, s3Encode } from "./s3-presign.ts";
import {
  buildIndex,
  listBucket,
  movieIdFromKey,
  ownMediaLink,
  ownPlayerUrl,
  parseListObjects,
  resetOwnMediaIndex,
  SELF_HOSTED_LINK_SECONDS,
  selfHostedConfig,
} from "./self-hosted-media.ts";
import { extractProgress, OWN_MEDIA_PROVIDER, PROGRESS_ORIGIN } from "./player-telemetry.ts";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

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

  it("signs extra query parameters too, sorted by name", async () => {
    const { query } = await presignSignature({ ...AWS_EXAMPLE, query: { "list-type": "2", "continuation-token": "a b/c" } });
    const names = query.split("&").map((pair) => pair.split("=")[0]);
    assert.deepEqual(names, [...names].sort());
    assert.match(query, /continuation-token=a%20b%2Fc/);
    assert.match(query, /list-type=2/);
  });

  it("encodes like S3 and dates like S3", () => {
    assert.equal(s3Encode("a b!'()*~"), "a%20b%21%27%28%29%2A~");
    assert.equal(amzDate(new Date("2026-12-06T21:05:09.123Z")), "20261206T210509Z");
  });
});

const ENV = { BLOMP_S3_ACCESS_KEY_ID: "id", BLOMP_S3_SECRET_ACCESS_KEY: "secret", BLOMP_S3_BUCKET: "me@example.com" };

function listXml(objects: { key: string; size?: number; modified?: string }[], next?: string) {
  const contents = objects
    .map((o) => `<Contents><Key>${o.key}</Key><LastModified>${o.modified ?? "2026-12-06T20:00:00.000Z"}</LastModified><Size>${o.size ?? 100}</Size></Contents>`)
    .join("");
  return `<?xml version="1.0"?><ListBucketResult><Name>b</Name>${contents}<IsTruncated>${next ? "true" : "false"}</IsTruncated>${next ? `<NextContinuationToken>${next}</NextContinuationToken>` : ""}</ListBucketResult>`;
}

describe("own media: finding the movie by its file name", () => {
  it("reads the TMDB id from the name or the folder", () => {
    assert.equal(movieIdFromKey("movies-514847-The.Hunt.2020.1080p.BluRay.x265.AC3.DUAL-SiSO.mkv"), "514847");
    assert.equal(movieIdFromKey("movies/movies-514847-The.Hunt.2020.mkv"), "514847");
    assert.equal(movieIdFromKey("Movies-514847-x.MP4"), "514847");
    assert.equal(movieIdFromKey("movie-27205-Inception.mp4"), "27205");
    assert.equal(movieIdFromKey("movies/514847/The.Hunt.2020.mkv"), "514847");
    assert.equal(movieIdFromKey("movies/0514847/x.webm"), "514847");
  });

  it("ignores everything else", () => {
    assert.equal(movieIdFromKey("movies/The.Hunt.2020.1080p.BluRay.x264.DUAL-SlzD.mkv"), null);
    assert.equal(movieIdFromKey("movies-514847-license.pdf"), null);
    assert.equal(movieIdFromKey("movies/514847/"), null);
    assert.equal(movieIdFromKey("movies/514847/extra/x.mkv"), null);
    assert.equal(movieIdFromKey("series-1399-S01E01.mkv"), null);
    assert.equal(movieIdFromKey("movies-514847.mkv"), null);
  });

  it("parses a listing page, entities and the next-page token", () => {
    const parsed = parseListObjects(listXml([{ key: "movies-1-Tom &amp; Jerry.mkv", size: 5 }], "tok&amp;en"));
    assert.deepEqual(parsed.objects, [{ key: "movies-1-Tom & Jerry.mkv", size: 5, lastModified: "2026-12-06T20:00:00.000Z" }]);
    assert.equal(parsed.nextToken, "tok&en");
    assert.equal(parseListObjects(listXml([])).nextToken, null);
  });

  it("picks the newest upload of a movie and skips empty files", () => {
    const index = buildIndex([
      { key: "movies-514847-old.mkv", size: 10, lastModified: "2026-12-01T00:00:00.000Z" },
      { key: "movies-514847-new.mkv", size: 10, lastModified: "2026-12-06T00:00:00.000Z" },
      { key: "movies-27205-empty.mkv", size: 0, lastModified: "2026-12-06T00:00:00.000Z" },
    ]);
    assert.deepEqual([...index], [["514847", "movies-514847-new.mkv"]]);
  });

  it("lists every page of the bucket with signed requests", async () => {
    const urls: string[] = [];
    const fakeFetch = (async (input: string) => {
      urls.push(input);
      const second = input.includes("continuation-token");
      return new Response(second ? listXml([{ key: "movies-2-b.mkv" }]) : listXml([{ key: "movies-1-a.mkv" }], "next"));
    }) as typeof fetch;
    const objects = await listBucket(selfHostedConfig(ENV)!, fakeFetch);
    assert.deepEqual(objects.map((o) => o.key), ["movies-1-a.mkv", "movies-2-b.mkv"]);
    assert.equal(urls.length, 2);
    for (const url of urls) {
      const parsed = new URL(url);
      assert.equal(parsed.host, "storage.blomp.com");
      assert.equal(parsed.pathname, "/me%40example.com");
      assert.equal(parsed.searchParams.get("list-type"), "2");
      assert.match(parsed.searchParams.get("X-Amz-Signature") ?? "", /^[0-9a-f]{64}$/);
    }
    assert.equal(new URL(urls[1]).searchParams.get("continuation-token"), "next");
  });

  it("hands out a link that expires, only for a movie we have", async () => {
    resetOwnMediaIndex();
    let lists = 0;
    const fakeFetch = (async () => {
      lists++;
      return new Response(listXml([{ key: "movies/movies-514847-The.Hunt.mkv" }]));
    }) as typeof fetch;
    const now = new Date("2026-12-06T22:00:00Z");
    const link = await ownMediaLink("514847", { env: ENV, fetchImpl: fakeFetch, now });
    assert.ok(link);
    const url = new URL(link.url);
    assert.equal(url.pathname, "/me%40example.com/movies/movies-514847-The.Hunt.mkv");
    assert.equal(url.searchParams.get("X-Amz-Expires"), String(SELF_HOSTED_LINK_SECONDS));
    assert.equal(link.expiresAt, new Date(now.getTime() + SELF_HOSTED_LINK_SECONDS * 1000).toISOString());
    assert.equal(await ownMediaLink("27205", { env: ENV, fetchImpl: fakeFetch, now }), null);
    assert.equal(lists, 1, "the listing is kept in memory, not asked again per request");
  });

  it("nothing without the keys, or for a bad id", async () => {
    resetOwnMediaIndex();
    const failFetch = (async () => {
      throw new Error("must not be called");
    }) as typeof fetch;
    assert.equal(await ownMediaLink("514847", { env: {}, fetchImpl: failFetch }), null);
    assert.equal(await ownMediaLink("../x", { env: ENV, fetchImpl: failFetch }), null);
  });

  it("a failed listing means no own player, not an error", async () => {
    resetOwnMediaIndex();
    const downFetch = (async () => new Response("nope", { status: 503 })) as typeof fetch;
    assert.equal(await ownMediaLink("514847", { env: ENV, fetchImpl: downFetch }), null);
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
});

describe("own media: the player", () => {
  it("opens our player page with the file in the fragment", () => {
    const url = ownPlayerUrl("https://storage.blomp.com/b/f.mkv?X-Amz-Signature=abc", { subtitleUrl: "/api/subtitles/1", title: "Ловът", startAt: "90" });
    assert.ok(url.startsWith("/bg-player.html#"));
    const fragment = new URLSearchParams(url.split("#")[1]);
    assert.equal(fragment.get("file"), "https://storage.blomp.com/b/f.mkv?X-Amz-Signature=abc");
    assert.equal(fragment.get("sub"), "/api/subtitles/1");
    assert.equal(fragment.get("title"), "Ловът");
    assert.equal(fragment.get("start"), "90");
    assert.equal(new URLSearchParams(ownPlayerUrl("https://x/f.mp4").split("#")[1]).has("sub"), false);
  });

  it("the player page plays a direct file without CORS mode and reports failures", () => {
    const page = read("public/bg-player.html");
    assert.match(page, /var file = params\.get\("file"\);/);
    assert.match(page, /if \(file\) video\.removeAttribute\("crossorigin"\);/);
    assert.match(page, /if \(file\) \{\n?\s*video\.addEventListener\("error", fail\);\s*video\.src = file;/);
  });

  it("its real position is saved for continue watching", () => {
    assert.equal(OWN_MEDIA_PROVIDER, 9);
    assert.ok(PROGRESS_ORIGIN[OWN_MEDIA_PROVIDER]);
    assert.deepEqual(extractProgress(OWN_MEDIA_PROVIDER, { type: "BG_AUDIO_PROGRESS", currentTime: 61.5, duration: 5400 }), { currentTime: 61.5, duration: 5400 });
    assert.equal(extractProgress(OWN_MEDIA_PROVIDER, { type: "OTHER" }), null);
  });

  it("player 1 when there is a copy: before the other БГ аудио players, selected", () => {
    const ui = read("components/movies/details/player-section.tsx");
    assert.match(ui, /return \[\.\.\.\(currentOwnMedia \? \[OWN_MEDIA_PLAYER\] : \[\]\), \.\.\.bgAudioPlayers, \.\.\.embeds\];/);
    assert.match(ui, /if \(!hasStartedRef\.current && !userChangedPlayerRef\.current\) setActivePlayer\(OWN_MEDIA_PLAYER\);/);
    assert.match(ui, /activePlayerRef\.current !== OWN_MEDIA_PLAYER\) \{\n\s*setActivePlayer\(embedUrl \? BG_AUDIO_PLAYER : BG_AUDIO_PLAYER_2\);/);
    assert.match(ui, /new Set\(\[BG_AUDIO_PLAYER, BG_AUDIO_PLAYER_2, OWN_MEDIA_PLAYER\]\)/);
  });

  it("the route is public, never cached, and the storage secrets stay out of the code", () => {
    const route = read("app/api/own-media/[tmdbId]/route.ts");
    assert.match(route, /"Cache-Control": "no-store"/);
    for (const file of ["lib/self-hosted-media.ts", "app/api/own-media/[tmdbId]/route.ts"]) {
      assert.doesNotMatch(read(file), /BLOMP_S3_(ACCESS_KEY_ID|SECRET_ACCESS_KEY|BUCKET)\s*[=:]\s*["']/);
    }
  });
});
