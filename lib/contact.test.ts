/**
 * lib/contact — the contact form: validation, bot checks, the e-mail, the
 * Resend call and the per-visitor hourly limit.
 *
 *   npm test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ANONYMOUS_NAME,
  CONTACT_LIMITS,
  buildContactEmail,
  describeDevice,
  parseContact,
  sendContactEmail,
  takeContactSlot,
  type LimitStore,
} from "./contact.ts";

const NOW = 1_800_000_000_000;
const form = (over: Record<string, unknown> = {}) => ({
  name: "Иван",
  email: "",
  category: "broken",
  message: "Плейърът не тръгва на Дюн.",
  website: "",
  startedAt: NOW - 30_000,
  ...over,
});

describe("parseContact", () => {
  it("accepts a normal message", () => {
    const r = parseContact(form(), NOW);
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.equal(r.bot, false);
      assert.deepEqual(r.value, { name: "Иван", email: "", category: "broken", message: "Плейърът не тръгва на Дюн." });
    }
  });

  it("allows an empty name and e-mail", () => {
    const r = parseContact(form({ name: "   ", email: undefined }), NOW);
    assert.ok(r.ok && r.value.name === "" && r.value.email === "");
  });

  it("rejects bad input with a specific error", () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ message: "кратко" }, "message_short"],
      [{ message: "         a        " }, "message_short"],
      [{ message: "x".repeat(CONTACT_LIMITS.messageMax + 1) }, "message_long"],
      [{ name: "x".repeat(CONTACT_LIMITS.name + 1) }, "name_long"],
      [{ email: "not-an-email" }, "email_invalid"],
      [{ email: "a@b" }, "email_invalid"],
      [{ email: "a b@c.com" }, "email_invalid"],
      [{ email: "x@y.com>, evil@z.com" }, "email_invalid"],
      [{ category: "spam" }, "category_invalid"],
      [{ category: undefined }, "category_invalid"],
    ];
    for (const [over, error] of cases) assert.deepEqual(parseContact(form(over), NOW), { ok: false, error }, JSON.stringify(over));
    for (const body of [null, "text", [1], 5]) assert.deepEqual(parseContact(body, NOW), { ok: false, error: "bad_request" });
  });

  it("cleans whitespace and control characters, keeps the message's lines", () => {
    const r = parseContact(form({ name: "  Мария \n  Петрова\t", email: " Me@Mail.BG ", message: "ред 1\r\nред 2\n\n\n\n\n\nред 3\u0000" }), NOW);
    assert.ok(r.ok);
    if (r.ok) {
      assert.equal(r.value.name, "Мария Петрова");
      assert.equal(r.value.email, "me@mail.bg");
      assert.equal(r.value.message, "ред 1\nред 2\n\n\nред 3");
    }
  });

  it("flags bots: honeypot filled, too fast, or no start time", () => {
    for (const over of [{ website: "http://spam" }, { startedAt: NOW - 500 }, { startedAt: undefined }, { startedAt: "x" }, { startedAt: 1 }, { startedAt: NOW + 60_000 }, { startedAt: NOW - CONTACT_LIMITS.maxFormAgeMs - 1 }]) {
      const r = parseContact(form(over), NOW);
      assert.ok(r.ok && r.bot, JSON.stringify(over));
    }
    const human = parseContact(form({ startedAt: NOW - CONTACT_LIMITS.minFillMs }), NOW);
    assert.ok(human.ok && !human.bot);
    const leftOpenAllDay = parseContact(form({ startedAt: NOW - CONTACT_LIMITS.maxFormAgeMs }), NOW);
    assert.ok(leftOpenAllDay.ok && !leftOpenAllDay.bot);
  });
});

describe("buildContactEmail", () => {
  const meta = { sentAt: new Date(NOW), userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36", locale: "bg" };

  it("names an anonymous sender 'Случаен потребител'", () => {
    const e = buildContactEmail({ name: "", email: "", category: "idea", message: "Добавете аниме." }, meta);
    assert.equal(e.subject, `💡 Идея — ${ANONYMOUS_NAME}`);
    assert.ok(e.text.includes(`От: ${ANONYMOUS_NAME}`));
    assert.equal(e.replyTo, undefined);
    assert.ok(e.text.includes("няма как да му отговориш"));
  });

  it("sets Reply-To to the visitor's e-mail", () => {
    const e = buildContactEmail({ name: "Иван", email: "ivan@mail.bg", category: "complaint", message: "Много реклами в плейъра." }, meta);
    assert.equal(e.replyTo, "ivan@mail.bg");
    assert.equal(e.subject, "😕 Оплакване — Иван");
    assert.ok(e.html.includes("Натисни „Отговор“"));
  });

  it("escapes HTML the visitor typed", () => {
    const e = buildContactEmail({ name: "<b>x</b>", email: "", category: "other", message: `<script>alert("x")</script> & 'q'` }, meta);
    assert.ok(!e.html.includes("<script>"));
    assert.ok(!e.html.includes("<b>x</b>"));
    assert.ok(e.html.includes("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;q&#39;"));
  });

  it("links the account of a signed-in sender", () => {
    const e = buildContactEmail({ name: "", email: "", category: "broken", message: "Не мога да добавя в списъка." }, { ...meta, userId: "user_123", userLabel: "ivan" });
    assert.ok(e.text.includes("ivan — https://auroraflix.cloud/admin/users/user_123"));
    const anon = buildContactEmail({ name: "", email: "", category: "broken", message: "Не мога да добавя в списъка." }, meta);
    assert.ok(anon.text.includes("не е влязъл в акаунт"));
  });

  it("shows the time in Sofia and the device", () => {
    const e = buildContactEmail({ name: "", email: "", category: "broken", message: "Нещо не работи тук." }, meta);
    assert.ok(e.text.includes("Устройство: Chrome, Windows компютър"));
    assert.match(e.text, /Изпратено: .*2027/);
  });
});

describe("describeDevice", () => {
  it("reads common user agents", () => {
    assert.equal(describeDevice(null), "неизвестно");
    assert.equal(describeDevice("Mozilla/5.0 (Linux; Android 14; Pixel) Chrome/130 Mobile Safari/537"), "Chrome, Android телефон");
    assert.equal(describeDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18) Version/18 Mobile Safari/604"), "Safari, iPhone/iPad");
    assert.equal(describeDevice("Mozilla/5.0 (Windows NT 10.0) Chrome/130 Safari/537 Edg/130"), "Edge, Windows компютър");
    assert.equal(describeDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 14) Gecko/20100101 Firefox/131"), "Firefox, Mac");
    assert.equal(describeDevice("AuroraFlix-App Dart/3.9 (dart:io)"), "приложение, приложението AuroraFlix");
  });
});

describe("sendContactEmail", () => {
  const email = { subject: "s", html: "<p>h</p>", text: "t", replyTo: "v@mail.bg" };

  it("posts to Resend with the key, the hidden recipient and reply_to", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const fake = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify({ id: "em_1" }), { status: 200 });
    }) as unknown as typeof fetch;
    const r = await sendContactEmail(email, { apiKey: "re_test", from: "AuroraFlix <contact@auroraflix.cloud>", to: "owner@example.com" }, fake);
    assert.deepEqual(r, { ok: true, id: "em_1" });
    assert.ok(seen);
    const { url, init } = seen as { url: string; init: RequestInit };
    assert.equal(url, "https://api.resend.com/emails");
    assert.equal((init.headers as Record<string, string>).Authorization, "Bearer re_test");
    assert.deepEqual(JSON.parse(init.body as string), {
      from: "AuroraFlix <contact@auroraflix.cloud>",
      to: ["owner@example.com"],
      subject: "s",
      html: "<p>h</p>",
      text: "t",
      reply_to: "v@mail.bg",
    });
  });

  it("reports a missing configuration, a Resend error and a network error", async () => {
    const never = (async () => assert.fail("must not call")) as unknown as typeof fetch;
    assert.equal((await sendContactEmail(email, { from: "f", to: "t" }, never)).ok, false);
    assert.equal((await sendContactEmail(email, { apiKey: "k", from: "f" }, never)).ok, false);

    const rejected = (async () => new Response(JSON.stringify({ name: "validation_error", message: "domain not verified" }), { status: 403 })) as unknown as typeof fetch;
    assert.deepEqual(await sendContactEmail(email, { apiKey: "k", from: "f", to: "t" }, rejected), { ok: false, reason: "Resend 403: validation_error domain not verified" });

    const down = (async () => {
      throw new Error("ECONNRESET");
    }) as unknown as typeof fetch;
    const r = await sendContactEmail(email, { apiKey: "k", from: "f", to: "t" }, down);
    assert.ok(!r.ok && r.reason.includes("ECONNRESET"));
  });
});

describe("takeContactSlot", () => {
  function memoryStore(): LimitStore & { keys: () => string[] } {
    const map = new Map<string, string>();
    return {
      keys: () => [...map.keys()],
      async match(key: RequestInfo | URL) {
        const v = map.get(String(key));
        return v === undefined ? undefined : new Response(v);
      },
      async put(key: RequestInfo | URL, response: Response) {
        map.set(String(key), await response.text());
      },
    } as LimitStore & { keys: () => string[] };
  }

  it("allows five an hour per visitor, then says when to retry", async () => {
    const store = memoryStore();
    for (let i = 0; i < CONTACT_LIMITS.perHour; i++) assert.equal((await takeContactSlot(store, "1.2.3.4", NOW + i)).allowed, true);
    const sixth = await takeContactSlot(store, "1.2.3.4", NOW + 60_000);
    assert.equal(sixth.allowed, false);
    assert.equal(sixth.retryAfterS, 3540);
    // Another visitor is not affected; an hour later it's open again.
    assert.equal((await takeContactSlot(store, "5.6.7.8", NOW)).allowed, true);
    assert.equal((await takeContactSlot(store, "1.2.3.4", NOW + 3_600_001)).allowed, true);
  });

  it("never stores the IP itself", async () => {
    const store = memoryStore();
    await takeContactSlot(store, "203.0.113.9", NOW);
    assert.equal(store.keys().length, 1);
    assert.ok(!store.keys()[0].includes("203.0.113.9"));
  });

  it("lets everything through without a store or an IP", async () => {
    assert.equal((await takeContactSlot(null, "1.2.3.4", NOW)).allowed, true);
    assert.equal((await takeContactSlot(memoryStore(), null, NOW)).allowed, true);
  });
});
