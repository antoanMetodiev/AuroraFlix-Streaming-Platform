/**
 * lib/subtitle-requests — what the site sends to the cloud subtitle workers
 * for the "Add subtitles" button. fetch is faked; nothing leaves the machine.
 *
 *   npm test
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { createRequest, getRequestStatus, parseTarget } from "./subtitle-requests.ts";

type Sent = { url: string; init: RequestInit };
let sent: Sent[] = [];
let reply: { status: number; body: unknown } = { status: 200, body: { status: null } };
const realFetch = globalThis.fetch;

beforeEach(() => {
  sent = [];
  reply = { status: 200, body: { status: null } };
  process.env.SUBTITLE_REQUESTS_SECRET = "test-secret";
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    sent.push({ url: String(url), init });
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("parseTarget", () => {
  it("takes a movie", () => {
    assert.deepEqual(parseTarget({ type: "movie", tmdbId: "550" }), { type: "movie", tmdbId: "550" });
  });

  it("takes an episode, with season and episode as numbers", () => {
    assert.deepEqual(parseTarget({ type: "series", tmdbId: "1399", season: "2", episode: "5" }), {
      type: "series",
      tmdbId: "1399",
      season: 2,
      episode: 5,
    });
    assert.deepEqual(parseTarget({ type: "series", tmdbId: "1399", season: 0, episode: 1 })?.type, "series", "specials (season 0) count");
  });

  it("refuses anything else", () => {
    assert.equal(parseTarget({ type: "movie", tmdbId: "abc" }), null);
    assert.equal(parseTarget({ type: "movie", tmdbId: "1; DROP TABLE" }), null);
    assert.equal(parseTarget({ type: "movie" }), null);
    assert.equal(parseTarget({ type: "person", tmdbId: "1" }), null);
    assert.equal(parseTarget({ type: "series", tmdbId: "1", season: "1" }), null, "no episode");
    assert.equal(parseTarget({ type: "series", tmdbId: "1", season: "1", episode: "0" }), null);
    assert.equal(parseTarget({ type: "series", tmdbId: "1", season: "1.5", episode: "1" }), null);
    assert.equal(parseTarget({ type: "series", tmdbId: "1", season: "-1", episode: "1" }), null);
  });
});

describe("getRequestStatus", () => {
  it("asks the movies worker, with the secret", async () => {
    reply = { status: 200, body: { status: "queued" } };
    assert.equal(await getRequestStatus({ type: "movie", tmdbId: "550" }), "queued");
    assert.equal(sent.length, 1);
    assert.match(sent[0].url, /cloud-movies-subtitles-generators.*\/requests\?tmdbId=550$/);
    assert.equal((sent[0].init.headers as Record<string, string>)["x-mt-secret"], "test-secret");
  });

  it("asks the series worker about one episode", async () => {
    await getRequestStatus({ type: "series", tmdbId: "1399", season: 2, episode: 5 });
    assert.match(sent[0].url, /cloud-series-subtitles-generators.*\/requests\?tmdbId=1399&season=2&episode=5$/);
  });

  it("is null when nobody asked yet", async () => {
    assert.equal(await getRequestStatus({ type: "movie", tmdbId: "550" }), null);
  });

  it("throws when the worker fails, so the route answers 502", async () => {
    reply = { status: 403, body: { error: "forbidden" } };
    await assert.rejects(getRequestStatus({ type: "movie", tmdbId: "550" }), /403/);
  });
});

describe("createRequest", () => {
  it("posts the movie with the viewer's id", async () => {
    reply = { status: 200, body: { status: "searching" } };
    assert.equal(await createRequest({ type: "movie", tmdbId: "550" }, "user_1"), "searching");
    assert.equal(sent[0].init.method, "POST");
    assert.match(sent[0].url, /cloud-movies-subtitles-generators.*\/requests$/);
    assert.deepEqual(JSON.parse(String(sent[0].init.body)), { tmdbId: "550", userId: "user_1" });
  });

  it("posts the episode to the series worker", async () => {
    reply = { status: 200, body: { status: "searching" } };
    await createRequest({ type: "series", tmdbId: "1399", season: 2, episode: 5 }, "user_1");
    assert.match(sent[0].url, /cloud-series-subtitles-generators.*\/requests$/);
    assert.deepEqual(JSON.parse(String(sent[0].init.body)), { tmdbId: "1399", season: 2, episode: 5, userId: "user_1" });
  });

  it("reports the daily limit", async () => {
    reply = { status: 429, body: { status: "limited" } };
    assert.equal(await createRequest({ type: "movie", tmdbId: "550" }, "user_1"), "limited");
  });

  it("throws when the worker fails", async () => {
    reply = { status: 500, body: { error: "internal error" } };
    await assert.rejects(createRequest({ type: "movie", tmdbId: "550" }, "user_1"), /500/);
  });
});
