"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/components/ui/link";
import { Check, CircleAlert, Lock, Mail, MessageCircle, Send, ShieldCheck, Sparkles, ThumbsDown, User } from "lucide-react";
import { useLocale } from "@/lib/i18n/locale-context";
import type { Locale } from "@/lib/i18n/dictionary";
import { track } from "@/lib/analytics";
import { CONTACT_LIMITS, type ContactCategory, type ContactError } from "@/lib/contact";

/**
 * /contact — visitors write to the site's creator. It never says where the
 * message goes (the address is a server secret, see app/api/contact), only
 * that it's private and read by the creator alone. An empty name is signed
 * "Случаен потребител" — and the form shows that live, so nobody is surprised.
 */

const CATEGORY_ICONS: Record<ContactCategory, typeof CircleAlert> = {
  broken: CircleAlert,
  complaint: ThumbsDown,
  idea: Sparkles,
  other: MessageCircle,
};

type Copy = {
  eyebrow: string;
  title: string;
  lead: string;
  promises: { title: string; body: string }[];
  categoryLabel: string;
  categories: Record<ContactCategory, string>;
  nameLabel: string;
  namePlaceholder: string;
  signedAs: string;
  anonymous: string;
  emailLabel: string;
  emailPlaceholder: string;
  emailHint: string;
  messageLabel: string;
  messagePlaceholder: Record<ContactCategory, string>;
  optional: string;
  privacyNote: string;
  send: string;
  sending: string;
  sentTitle: string;
  sentBody: string;
  sentBodyReply: string;
  another: string;
  home: string;
  errors: Record<ContactError | "limited" | "unavailable" | "network", string>;
};

const COPY: Record<Locale, Copy> = {
  bg: {
    eyebrow: "Пиши ми",
    title: "Нещо не е наред? Кажи ми.",
    lead: "Не работи плейър, не можеш да направиш нещо, имаш оплакване или идея — пиши ми тук и ще го оправя.",
    promises: [
      { title: "Поверително", body: "Съобщението ти не се публикува никъде и не се споделя с никого." },
      { title: "Чета го само аз", body: "Отива директно при създателя на AuroraFlix — няма екип, няма бот." },
      { title: "Без акаунт", body: "Не е нужна регистрация. Името и имейлът са по желание." },
    ],
    categoryLabel: "За какво става дума?",
    categories: { broken: "Нещо не работи", complaint: "Оплакване", idea: "Идея", other: "Друго" },
    nameLabel: "Име",
    namePlaceholder: "Как да те наричам?",
    signedAs: "Ще бъде подписано като",
    anonymous: "Случаен потребител",
    emailLabel: "Имейл за отговор",
    emailPlaceholder: "ime@primer.bg",
    emailHint: "Само ако искаш да ти отговоря. Виждам го само аз.",
    messageLabel: "Съобщение",
    messagePlaceholder: {
      broken: "Какво не работи? На кой филм/сериал и какво се случва?",
      complaint: "Какво не ти харесва?",
      idea: "Какво би искал да има в AuroraFlix?",
      other: "Пиши каквото искаш…",
    },
    optional: "по желание",
    privacyNote: "Съобщението е поверително — вижда го само създателят на сайта.",
    send: "Изпрати",
    sending: "Изпращам…",
    sentTitle: "Получих го. Благодаря!",
    sentBody: "Съобщението ти стигна до мен. Ще го прочета и ще оправя каквото мога.",
    sentBodyReply: "Съобщението ти стигна до мен. Ще ти отговоря на имейла, който остави.",
    another: "Напиши още едно",
    home: "Към началото",
    errors: {
      message_short: `Напиши поне ${CONTACT_LIMITS.messageMin} знака, за да разбера за какво става дума.`,
      message_long: `Съобщението е твърде дълго (най-много ${CONTACT_LIMITS.messageMax} знака).`,
      name_long: `Името е твърде дълго (най-много ${CONTACT_LIMITS.name} знака).`,
      email_invalid: "Този имейл не изглежда правилен. Провери го или остави полето празно.",
      category_invalid: "Избери за какво става дума.",
      bad_request: "Нещо се обърка. Опитай пак.",
      limited: "Изпрати много съобщения за кратко. Опитай пак след малко.",
      unavailable: "В момента не мога да получа съобщението. Опитай пак след няколко минути.",
      network: "Няма връзка. Провери интернета и опитай пак.",
    },
  },
  en: {
    eyebrow: "Write to me",
    title: "Something wrong? Tell me.",
    lead: "A player doesn't work, you can't do something, you have a complaint or an idea — write here and I'll fix it.",
    promises: [
      { title: "Private", body: "Your message is never published or shared with anyone." },
      { title: "Only I read it", body: "It goes straight to the creator of AuroraFlix — no team, no bot." },
      { title: "No account needed", body: "No sign-up. Name and e-mail are optional." },
    ],
    categoryLabel: "What is it about?",
    categories: { broken: "Something's broken", complaint: "Complaint", idea: "Idea", other: "Other" },
    nameLabel: "Name",
    namePlaceholder: "What should I call you?",
    signedAs: "It will be signed as",
    anonymous: "Random user",
    emailLabel: "Reply e-mail",
    emailPlaceholder: "name@example.com",
    emailHint: "Only if you want a reply. Only I can see it.",
    messageLabel: "Message",
    messagePlaceholder: {
      broken: "What doesn't work? Which movie/series and what happens?",
      complaint: "What don't you like?",
      idea: "What would you like to see on AuroraFlix?",
      other: "Write anything…",
    },
    optional: "optional",
    privacyNote: "Your message is private — only the site's creator sees it.",
    send: "Send",
    sending: "Sending…",
    sentTitle: "Got it. Thank you!",
    sentBody: "Your message reached me. I'll read it and fix what I can.",
    sentBodyReply: "Your message reached me. I'll reply to the e-mail you left.",
    another: "Write another one",
    home: "Back home",
    errors: {
      message_short: `Write at least ${CONTACT_LIMITS.messageMin} characters so I understand what it's about.`,
      message_long: `The message is too long (at most ${CONTACT_LIMITS.messageMax} characters).`,
      name_long: `The name is too long (at most ${CONTACT_LIMITS.name} characters).`,
      email_invalid: "That e-mail doesn't look right. Check it or leave the field empty.",
      category_invalid: "Choose what it's about.",
      bad_request: "Something went wrong. Try again.",
      limited: "You sent a lot of messages in a short time. Try again a bit later.",
      unavailable: "I can't receive messages right now. Try again in a few minutes.",
      network: "No connection. Check your internet and try again.",
    },
  },
};

const PROMISE_ICONS = [Lock, ShieldCheck, User];

type Status = { kind: "idle" } | { kind: "sending" } | { kind: "sent"; withReply: boolean } | { kind: "error"; error: keyof Copy["errors"] };

export function ContactView() {
  const { locale } = useLocale();
  const copy = COPY[locale];

  const [category, setCategory] = useState<ContactCategory>("broken");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState(""); // honeypot — people never see it
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const startedAt = useRef(0);
  const messageRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    startedAt.current = Date.now();
  }, []);

  const trimmed = message.trim();
  const tooShort = trimmed.length < CONTACT_LIMITS.messageMin;
  const sending = status.kind === "sending";
  const signature = name.trim() || copy.anonymous;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending) return;
    if (tooShort) {
      setStatus({ kind: "error", error: "message_short" });
      messageRef.current?.focus();
      return;
    }
    setStatus({ kind: "sending" });
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, category, message, website, startedAt: startedAt.current, locale }),
      });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: keyof Copy["errors"] };
      if (response.ok && data.ok) {
        track("contact_sent", { category, with_email: Boolean(email.trim()), with_name: Boolean(name.trim()) });
        setStatus({ kind: "sent", withReply: Boolean(email.trim()) });
        return;
      }
      const error = data.error && data.error in copy.errors ? data.error : response.status === 429 ? "limited" : "unavailable";
      setStatus({ kind: "error", error });
    } catch {
      setStatus({ kind: "error", error: "network" });
    }
  };

  const reset = () => {
    setMessage("");
    setStatus({ kind: "idle" });
    startedAt.current = Date.now();
  };

  return (
    <div className="relative w-full flex-1 overflow-hidden">
      {/* Soft aurora glow behind the page. */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -top-40 left-1/2 h-[28rem] w-[56rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(56,189,248,0.16),transparent)] blur-2xl" />
        <div className="absolute top-40 -right-40 h-[24rem] w-[32rem] rounded-full bg-[radial-gradient(closest-side,rgba(139,92,246,0.14),transparent)] blur-2xl" />
      </div>

      <div className="relative mx-auto grid w-full max-w-6xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_1.15fr] lg:gap-16 lg:py-20">
        {/* Left: what this is and the promises. */}
        <section className="contact-rise flex flex-col">
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-foreground/15 bg-foreground/[0.06] px-3 py-1 text-xs font-semibold tracking-widest text-foreground/70 uppercase">
            <Mail size={14} aria-hidden />
            {copy.eyebrow}
          </span>
          <h1 className="mt-5 text-3xl leading-tight font-bold tracking-tight text-foreground sm:text-4xl lg:text-5xl">{copy.title}</h1>
          <p className="mt-4 max-w-md text-base leading-relaxed text-foreground/65">{copy.lead}</p>

          <ul className="mt-8 flex flex-col gap-3">
            {copy.promises.map((promise, i) => {
              const Icon = PROMISE_ICONS[i];
              return (
                <li
                  key={promise.title}
                  className="contact-rise flex items-start gap-4 rounded-2xl border border-foreground/10 bg-foreground/[0.04] p-4"
                  style={{ animationDelay: `${120 + i * 90}ms` }}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-foreground/[0.08] text-foreground">
                    <Icon size={18} aria-hidden />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-foreground">{promise.title}</span>
                    <span className="mt-0.5 block text-sm leading-relaxed text-foreground/60">{promise.body}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Right: the form, or the thank-you card. */}
        <section className="contact-rise relative" style={{ animationDelay: "80ms" }}>
          <div className="rounded-3xl border border-foreground/12 bg-foreground/[0.045] p-5 shadow-[0_30px_80px_-30px_rgba(56,189,248,0.25),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl sm:p-8">
            {status.kind === "sent" ? (
              <div className="flex min-h-[26rem] flex-col items-center justify-center text-center" role="status" aria-live="polite">
                <span className="contact-pop flex h-20 w-20 items-center justify-center rounded-full bg-white text-neutral-900 shadow-[0_0_60px_-10px_rgba(255,255,255,0.6)]">
                  <Check size={38} strokeWidth={2.5} aria-hidden />
                </span>
                <h2 className="mt-6 text-2xl font-bold text-foreground">{copy.sentTitle}</h2>
                <p className="mt-3 max-w-sm text-sm leading-relaxed text-foreground/65">
                  {status.withReply ? copy.sentBodyReply : copy.sentBody}
                </p>
                <div className="mt-8 flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={reset}
                    className="rounded-full border border-foreground/20 px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-foreground/10"
                  >
                    {copy.another}
                  </button>
                  <Link href="/" className="rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-neutral-900 transition-transform hover:scale-[1.03]">
                    {copy.home}
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={submit} noValidate className="flex flex-col gap-6">
                <fieldset>
                  <legend className="mb-3 text-sm font-semibold text-foreground/85">{copy.categoryLabel}</legend>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(Object.keys(CATEGORY_ICONS) as ContactCategory[]).map((key) => {
                      const Icon = CATEGORY_ICONS[key];
                      const active = key === category;
                      return (
                        <label
                          key={key}
                          className={`group flex cursor-pointer flex-col items-center gap-2 rounded-2xl border px-2 py-3.5 text-center text-xs font-semibold transition-all duration-200 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-white ${
                            active
                              ? "border-white bg-white text-neutral-900 shadow-[0_10px_30px_-10px_rgba(255,255,255,0.5)]"
                              : "border-foreground/12 bg-foreground/[0.03] text-foreground/70 hover:border-foreground/30 hover:text-foreground"
                          }`}
                        >
                          <input
                            type="radio"
                            name="category"
                            value={key}
                            checked={active}
                            onChange={() => setCategory(key)}
                            className="sr-only"
                          />
                          <Icon size={20} aria-hidden className={`transition-transform duration-200 ${active ? "scale-110" : "group-hover:scale-110"}`} />
                          {copy.categories[key]}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label={copy.nameLabel} optional={copy.optional} htmlFor="contact-name">
                    <input
                      id="contact-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={CONTACT_LIMITS.name}
                      autoComplete="name"
                      placeholder={copy.namePlaceholder}
                      className={inputClass}
                    />
                    <p className="mt-2 text-xs leading-relaxed text-foreground/50" aria-live="polite">
                      <User size={12} aria-hidden className="mr-1.5 inline-block -translate-y-px" />
                      {copy.signedAs}{" "}
                      <span className={`font-semibold ${name.trim() ? "text-foreground/85" : "text-sky-300"}`}>„{signature}“</span>
                    </p>
                  </Field>

                  <Field label={copy.emailLabel} optional={copy.optional} htmlFor="contact-email">
                    <input
                      id="contact-email"
                      type="email"
                      inputMode="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      maxLength={CONTACT_LIMITS.email}
                      autoComplete="email"
                      placeholder={copy.emailPlaceholder}
                      aria-invalid={status.kind === "error" && status.error === "email_invalid"}
                      className={inputClass}
                    />
                    <p className="mt-2 text-xs text-foreground/50">{copy.emailHint}</p>
                  </Field>
                </div>

                <Field label={copy.messageLabel} htmlFor="contact-message">
                  <div className="relative">
                    <textarea
                      id="contact-message"
                      ref={messageRef}
                      value={message}
                      onChange={(e) => {
                        setMessage(e.target.value);
                        if (status.kind === "error") setStatus({ kind: "idle" });
                      }}
                      maxLength={CONTACT_LIMITS.messageMax}
                      rows={6}
                      placeholder={copy.messagePlaceholder[category]}
                      aria-invalid={status.kind === "error" && (status.error === "message_short" || status.error === "message_long")}
                      className={`${inputClass} min-h-40 resize-y pb-8 leading-relaxed`}
                    />
                    <span
                      className={`pointer-events-none absolute right-4 bottom-3 text-[11px] tabular-nums ${
                        message.length > CONTACT_LIMITS.messageMax * 0.9 ? "text-amber-300" : "text-foreground/35"
                      }`}
                    >
                      {message.length}/{CONTACT_LIMITS.messageMax}
                    </span>
                  </div>
                </Field>

                {/* Honeypot: hidden from people and screen readers; bots fill it in. */}
                <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
                  <label>
                    Website
                    <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
                  </label>
                </div>

                {status.kind === "error" && (
                  <p role="alert" className="contact-shake rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                    {copy.errors[status.error]}
                  </p>
                )}

                <div className="flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="flex items-center gap-2 text-xs text-foreground/50">
                    <Lock size={13} aria-hidden className="shrink-0" />
                    {copy.privacyNote}
                  </p>
                  <button
                    type="submit"
                    disabled={sending}
                    className="group inline-flex items-center justify-center gap-2 rounded-full bg-white px-7 py-3 text-sm font-bold text-neutral-900 shadow-[0_10px_30px_-10px_rgba(255,255,255,0.55)] transition-all duration-200 enabled:hover:scale-[1.03] enabled:active:scale-[0.98] disabled:opacity-60"
                  >
                    {sending ? (
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-neutral-900/30 border-t-neutral-900" aria-hidden />
                    ) : (
                      <Send size={16} aria-hidden className="transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    )}
                    {sending ? copy.sending : copy.send}
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

const inputClass =
  "w-full rounded-2xl border border-foreground/12 bg-black/40 px-4 py-3 text-sm text-foreground placeholder:text-foreground/30 outline-none transition-all duration-200 focus:border-white/60 focus:bg-black/60 focus:shadow-[0_0_0_4px_rgba(255,255,255,0.08)] aria-[invalid=true]:border-red-400/60";

function Field({ label, optional, htmlFor, children }: { label: string; optional?: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-2 flex items-baseline gap-2 text-sm font-semibold text-foreground/85">
        {label}
        {optional && <span className="text-xs font-normal text-foreground/40">({optional})</span>}
      </label>
      {children}
    </div>
  );
}
