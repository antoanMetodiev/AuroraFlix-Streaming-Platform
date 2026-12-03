/**
 * The contact form (/contact, app/api/contact): visitors write to the site's
 * creator — something doesn't work, a complaint, an idea. The message goes
 * by Resend to an address only the server knows (CONTACT_TO_EMAIL, a Worker
 * secret); the page never shows where it goes. With a reply e-mail the
 * owner can simply press Reply (it's the Reply-To).
 *
 * Everything here is plain functions (fetch and the cache are passed in), so
 * lib/contact.test.ts covers it without a network.
 */

export const CONTACT_CATEGORIES = ["broken", "complaint", "idea", "other"] as const;
export type ContactCategory = (typeof CONTACT_CATEGORIES)[number];

/** Shown instead of a name the visitor left empty — the form says so. */
export const ANONYMOUS_NAME = "Случаен потребител";

export const CONTACT_LIMITS = {
  name: 60,
  email: 120,
  messageMin: 10,
  messageMax: 4000,
  /** Messages per visitor (IP) per hour. */
  perHour: 5,
  /** A person needs a few seconds to write anything; a bot doesn't. */
  minFillMs: 2500,
  /** A form open longer than this is reloaded by any person; a forged start time isn't. */
  maxFormAgeMs: 24 * 3_600_000,
} as const;

export type ContactInput = {
  name: string;
  email: string;
  category: ContactCategory;
  message: string;
};

export type ContactError = "message_short" | "message_long" | "name_long" | "email_invalid" | "category_invalid" | "bad_request";

export type ParsedContact =
  | { ok: true; value: ContactInput; bot: boolean }
  | { ok: false; error: ContactError };

const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/;

/** Collapses runs of spaces and strips control characters (keeps new lines in the message). */
function clean(value: unknown, keepNewLines = false): string {
  if (typeof value !== "string") return "";
  const noControl = keepNewLines
    ? value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "")
    : value.replace(/[\u0000-\u001F\u007F]/g, " ");
  return keepNewLines ? noControl.replace(/\n{4,}/g, "\n\n\n").trim() : noControl.replace(/\s+/g, " ").trim();
}

/**
 * Validates the posted form. `bot` is true when the hidden honeypot field is
 * filled in or the form came back faster than a person can type — the
 * caller then answers "sent" without sending anything.
 */
export function parseContact(body: unknown, now = Date.now()): ParsedContact {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "bad_request" };
  const b = body as Record<string, unknown>;

  const name = clean(b.name);
  const email = clean(b.email).toLowerCase();
  const message = clean(b.message, true);
  const category = b.category;

  if (!CONTACT_CATEGORIES.includes(category as ContactCategory)) return { ok: false, error: "category_invalid" };
  if (name.length > CONTACT_LIMITS.name) return { ok: false, error: "name_long" };
  if (email && (email.length > CONTACT_LIMITS.email || !EMAIL_RE.test(email))) return { ok: false, error: "email_invalid" };
  if (message.length < CONTACT_LIMITS.messageMin) return { ok: false, error: "message_short" };
  if (message.length > CONTACT_LIMITS.messageMax) return { ok: false, error: "message_long" };

  const honeypot = typeof b.website === "string" && b.website.trim() !== "";
  const startedAt = typeof b.startedAt === "number" ? b.startedAt : NaN;
  const age = now - startedAt;
  // Too fast for a person, or a made-up start time (in the future, or a
  // page left open for more than a day is not a form someone just filled).
  const implausible = !Number.isFinite(age) || age < CONTACT_LIMITS.minFillMs || age > CONTACT_LIMITS.maxFormAgeMs;

  return { ok: true, value: { name, email, category: category as ContactCategory, message }, bot: honeypot || implausible };
}

export const CATEGORY_LABELS: Record<ContactCategory, { emoji: string; label: string }> = {
  broken: { emoji: "🛠️", label: "Нещо не работи" },
  complaint: { emoji: "😕", label: "Оплакване" },
  idea: { emoji: "💡", label: "Идея" },
  other: { emoji: "💬", label: "Друго" },
};

export type ContactMeta = {
  /** Clerk user id when the sender was signed in. */
  userId?: string | null;
  /** Their username / e-mail on the site, when signed in. */
  userLabel?: string | null;
  userAgent?: string | null;
  /** The site language they wrote from. */
  locale?: string | null;
  sentAt: Date;
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

/** A short, readable description of the browser and device from the user agent. */
export function describeDevice(userAgent: string | null | undefined): string {
  if (!userAgent) return "неизвестно";
  const ua = userAgent;
  const device = /AuroraFlix-App/i.test(ua)
    ? "приложението AuroraFlix"
    : /iPhone|iPad/i.test(ua)
      ? "iPhone/iPad"
      : /Android/i.test(ua)
        ? /Mobile/i.test(ua) ? "Android телефон" : "Android таблет/TV"
        : /Windows/i.test(ua)
          ? "Windows компютър"
          : /Macintosh|Mac OS X/i.test(ua)
            ? "Mac"
            : /Linux/i.test(ua)
              ? "Linux компютър"
              : "друго устройство";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : /Dart\//.test(ua)
              ? "приложение"
              : "друг браузър";
  return `${browser}, ${device}`;
}

export type ContactEmail = { subject: string; html: string; text: string; replyTo?: string };

/** The e-mail the owner gets. */
export function buildContactEmail(input: ContactInput, meta: ContactMeta, siteUrl = "https://auroraflix.cloud"): ContactEmail {
  const { emoji, label } = CATEGORY_LABELS[input.category];
  const name = input.name || ANONYMOUS_NAME;
  const when = meta.sentAt.toLocaleString("bg-BG", { timeZone: "Europe/Sofia", dateStyle: "long", timeStyle: "short" });
  const device = describeDevice(meta.userAgent);
  const account = meta.userId ? `${meta.userLabel || "влязъл потребител"} — ${siteUrl}/admin/users/${meta.userId}` : "не е влязъл в акаунт";
  const subject = `${emoji} ${label} — ${name}`;

  const rows: [string, string][] = [
    ["От", name],
    ["Имейл за отговор", input.email || "не е оставил — няма как да му отговориш"],
    ["Акаунт", account],
    ["Устройство", device],
    ["Език на сайта", meta.locale === "en" ? "английски" : "български"],
    ["Изпратено", when],
  ];

  const text = [
    `${emoji} ${label}`,
    "",
    input.message,
    "",
    "—",
    ...rows.map(([k, v]) => `${k}: ${v}`),
    input.email ? "\nНатисни „Отговор“, за да пишеш директно на човека." : "",
  ].join("\n");

  const html = `<!doctype html><html><body style="margin:0;background:#0b0d12;padding:24px 12px;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#e6e8ee">
<div style="max-width:600px;margin:0 auto;background:#141821;border:1px solid #262c3a;border-radius:18px;overflow:hidden">
  <div style="padding:20px 24px;background:linear-gradient(135deg,#0c4a6e,#1e1b4b)">
    <div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#7dd3fc;font-weight:700">AuroraFlix · ново съобщение</div>
    <div style="margin-top:6px;font-size:22px;font-weight:700;color:#fff">${emoji} ${escapeHtml(label)}</div>
  </div>
  <div style="padding:24px">
    <div style="font-size:15px;line-height:1.65;white-space:pre-wrap;color:#f1f3f8;background:#0f1219;border:1px solid #232938;border-radius:12px;padding:16px 18px">${escapeHtml(input.message)}</div>
    <table role="presentation" style="margin-top:20px;width:100%;border-collapse:collapse;font-size:13px">
      ${rows
        .map(
          ([k, v]) =>
            `<tr><td style="padding:6px 0;color:#8b93a7;width:140px;vertical-align:top">${escapeHtml(k)}</td><td style="padding:6px 0;color:#e6e8ee">${escapeHtml(v)}</td></tr>`
        )
        .join("")}
    </table>
    ${input.email ? `<p style="margin:18px 0 0;font-size:13px;color:#7dd3fc">Натисни „Отговор“, за да пишеш директно на човека.</p>` : ""}
  </div>
</div>
<p style="text-align:center;font-size:11px;color:#5b6273;margin-top:14px">Изпратено от формата на ${escapeHtml(siteUrl.replace(/^https?:\/\//, ""))}/contact</p>
</body></html>`;

  return { subject, html, text, ...(input.email ? { replyTo: input.email } : {}) };
}

export type ResendConfig = { apiKey?: string; from: string; to?: string };

/** Sends through Resend. Never throws; ok=false with a reason for the logs. */
export async function sendContactEmail(
  email: ContactEmail,
  config: ResendConfig,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: true; id?: string } | { ok: false; reason: string }> {
  if (!config.apiKey || !config.to) return { ok: false, reason: "not configured (RESEND_API_KEY / CONTACT_TO_EMAIL)" };
  try {
    const response = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: config.from,
        to: [config.to],
        subject: email.subject,
        html: email.html,
        text: email.text,
        ...(email.replyTo ? { reply_to: email.replyTo } : {}),
      }),
    });
    const data = (await response.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
    if (!response.ok) return { ok: false, reason: `Resend ${response.status}: ${data.name ?? ""} ${data.message ?? ""}`.trim() };
    return { ok: true, id: data.id };
  } catch (error) {
    return { ok: false, reason: `Resend unreachable: ${(error as Error).message}` };
  }
}

/** The bits of the Cache API the rate limit uses (caches.default on Workers). */
export type LimitStore = Pick<Cache, "match" | "put">;

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * At most CONTACT_LIMITS.perHour messages per visitor per hour, counted in
 * the edge cache under a hash of their IP (the IP itself is never stored).
 * Per data centre — enough against someone hammering the form. Without a
 * store (next dev) everything is allowed. Call it only for real sends.
 */
export async function takeContactSlot(
  store: LimitStore | null,
  ip: string | null,
  now = Date.now()
): Promise<{ allowed: boolean; retryAfterS: number }> {
  if (!store || !ip) return { allowed: true, retryAfterS: 0 };
  const key = `https://auroraflix.cloud/__limits/contact/${await sha256(`contact:${ip}`)}`;
  let state = { count: 0, resetAt: now + 3_600_000 };
  try {
    const hit = await store.match(key);
    if (hit) {
      const saved = (await hit.json()) as typeof state;
      if (saved.resetAt > now) state = saved;
    }
  } catch {
    // A broken entry just starts a fresh hour.
  }
  const retryAfterS = Math.max(1, Math.ceil((state.resetAt - now) / 1000));
  if (state.count >= CONTACT_LIMITS.perHour) return { allowed: false, retryAfterS };
  state.count += 1;
  await store
    .put(key, new Response(JSON.stringify(state), { headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${retryAfterS}` } }))
    .catch(() => undefined);
  return { allowed: true, retryAfterS: 0 };
}
