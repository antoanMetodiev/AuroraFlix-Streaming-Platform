"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

/**
 * The building blocks that make the admin pages readable at a glance, for
 * someone who has never looked at a dashboard: a plain-words summary on top,
 * numbered sections, big numbers that say in a sentence what they count, and
 * a "what does this mean" line under every chart. Status colour always comes
 * with an emoji and a word, never colour alone.
 */

export type Tone = "good" | "bad" | "warn" | "info";

const TONE: Record<Tone, { box: string; dot: string }> = {
  good: { box: "border-emerald-300/25 bg-emerald-500/[0.08]", dot: "✅" },
  bad: { box: "border-rose-300/25 bg-rose-500/[0.08]", dot: "⚠️" },
  warn: { box: "border-amber-300/25 bg-amber-500/[0.08]", dot: "👀" },
  info: { box: "border-white/10 bg-white/[0.04]", dot: "💡" },
};

/** Page title with one emoji and a sentence of what the page is for, plus a fold-out "how to read this". */
export function PageIntro({ emoji, title, lead, help }: { emoji: string; title: string; lead: string; help?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-w-0">
      <h1 className="flex items-center gap-3 font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
        <span aria-hidden>{emoji}</span>
        {title}
      </h1>
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-foreground/70">{lead}</p>
      {help && (
        <div className="mt-2">
          <button type="button" onClick={() => setOpen(!open)} className="inline-flex items-center gap-1.5 text-sm font-medium text-violet-300 hover:text-violet-200">
            ❓ Как да чета тази страница?
            <ChevronDown size={15} className={`transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
          {open && <div className="mt-2 max-w-3xl space-y-1.5 rounded-xl border border-white/10 bg-white/[0.04] p-4 text-sm leading-relaxed text-foreground/75">{help}</div>}
        </div>
      )}
    </div>
  );
}

/** "Накратко" — the page's story in a few sentences, each marked good / bad / worth a look. */
export function Summary({ title = "Накратко", items }: { title?: string; items: { tone: Tone; text: React.ReactNode }[] }) {
  if (!items.length) return null;
  return (
    <section className="rounded-2xl border border-violet-300/25 bg-gradient-to-br from-violet-500/[0.12] to-transparent p-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-foreground">📝 {title}</h2>
      <ul className="mt-3 space-y-2.5">
        {items.map((item, i) => (
          <li key={i} className="flex gap-3 text-[0.9375rem] leading-relaxed text-foreground/90">
            <span className="shrink-0" aria-hidden>
              {TONE[item.tone].dot}
            </span>
            <span>{item.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A numbered chapter of the page: "1 · Колко хора идват". */
export function Section({ n, emoji, title, lead, children }: { n?: number; emoji: string; title: string; lead?: string; children: React.ReactNode }) {
  return (
    <section className="pt-4">
      <div className="mb-4 flex items-start gap-3 border-b border-white/10 pb-3">
        {n != null && <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-violet-500/25 font-display text-base font-bold text-violet-100">{n}</span>}
        <div className="min-w-0">
          <h2 className="font-display text-2xl font-semibold text-foreground">
            <span aria-hidden>{emoji}</span> {title}
          </h2>
          {lead && <p className="mt-0.5 text-sm text-foreground/60">{lead}</p>}
        </div>
      </div>
      <div className="space-y-6">{children}</div>
    </section>
  );
}

/** A big number that says in words what it is. */
export function BigStat({
  emoji,
  value,
  label,
  explain,
  change,
  accent,
}: {
  emoji: string;
  value: string;
  label: string;
  explain?: string;
  change?: { text: string; tone: Tone } | null;
  accent?: boolean;
}) {
  return (
    <div className={`flex flex-col rounded-2xl border p-4 sm:p-5 ${accent ? "border-violet-300/30 bg-violet-500/10" : "border-white/10 bg-white/[0.03]"}`}>
      <p className="flex items-center gap-2 text-sm font-semibold text-foreground/80">
        <span className="text-xl" aria-hidden>
          {emoji}
        </span>
        {label}
      </p>
      <p className="mt-2 font-display text-4xl font-semibold text-foreground tabular-nums">{value}</p>
      {change && (
        <p className={`mt-1 text-sm font-medium ${change.tone === "good" ? "text-emerald-300" : change.tone === "bad" ? "text-rose-300" : "text-foreground/55"}`}>{change.text}</p>
      )}
      {explain && <p className="mt-2 text-xs leading-relaxed text-foreground/55">{explain}</p>}
    </div>
  );
}

/** One chart/list box with a title, and a 💡 line saying how to read it. */
export function Panel({
  emoji,
  title,
  explain,
  action,
  children,
  className = "",
}: {
  emoji?: string;
  title: string;
  explain?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`min-w-0 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5 ${className}`}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <h3 className="flex items-center gap-2 text-lg font-semibold text-foreground">
          {emoji && <span aria-hidden>{emoji}</span>}
          {title}
        </h3>
        {action}
      </div>
      {explain && <p className="-mt-1 mb-4 rounded-lg bg-white/[0.04] px-3 py-2 text-[0.8125rem] leading-relaxed text-foreground/65">💡 {explain}</p>}
      {children}
    </section>
  );
}

/** A labelled progress bar: "Имена на български — 1 234 от 5 000 (25%)". */
export function ProgressRow({ label, done, total, hint }: { label: string; done: number; total: number; hint?: string }) {
  const share = total > 0 ? Math.min(1, done / total) : 0;
  const pctText = total > 0 ? `${Math.round(share * 1000) / 10}%` : "—";
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="font-medium text-foreground/90">{label}</span>
        <span className="text-foreground/70 tabular-nums">
          <span className="font-semibold text-foreground">{done.toLocaleString("bg-BG")}</span> от {total.toLocaleString("bg-BG")} · <span className="font-semibold text-foreground">{pctText}</span>
        </span>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-white/[0.07]">
        <div className={`h-full rounded-full ${share >= 0.999 ? "bg-emerald-400" : "bg-violet-400"}`} style={{ width: `${share * 100}%` }} />
      </div>
      {hint && <p className="mt-1 text-xs text-foreground/50">{hint}</p>}
    </div>
  );
}

/** "▲ с 5 повече (+20%) от предишните 7 дни" — comparison in words. */
export function compare(now: number, before: number, period: string, moreIsGood = true): { text: string; tone: Tone } | null {
  if (!now && !before) return null;
  if (!before) return { text: `🆕 няма данни за ${period} за сравнение`, tone: "info" };
  const diff = now - before;
  if (diff === 0) return { text: `➖ колкото през ${period}`, tone: "info" };
  const pct = Math.round((Math.abs(diff) / before) * 100);
  const up = diff > 0;
  return {
    text: `${up ? "▲" : "▼"} с ${Math.abs(diff).toLocaleString("bg-BG")} ${up ? "повече" : "по-малко"} (${up ? "+" : "−"}${pct}%) от ${period}`,
    tone: up === moreIsGood ? "good" : "bad",
  };
}

/** Bulgarian plural: plural(3, "посещение", "посещения"). */
export const plural = (n: number, one: string, many: string) => `${n.toLocaleString("bg-BG")} ${Math.abs(n) === 1 ? one : many}`;

/** "Днес" / "Вчера" / "понеделник, 1 дек." — for grouping a feed by day. */
export function dayLabel(value: string | number) {
  const date = new Date(value);
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((start(new Date()) - start(date)) / 86_400_000);
  if (days === 0) return "Днес";
  if (days === 1) return "Вчера";
  return date.toLocaleDateString("bg-BG", { weekday: "long", day: "numeric", month: "short" });
}

/** Groups items by dayLabel of their timestamp, keeping order. */
export function byDay<T>(items: T[], at: (item: T) => string | number) {
  const groups: { day: string; items: T[] }[] = [];
  for (const item of items) {
    const day = dayLabel(at(item));
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(item);
    else groups.push({ day, items: [item] });
  }
  return groups;
}
