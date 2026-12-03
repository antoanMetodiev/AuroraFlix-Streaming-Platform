"use client";

import { useId, useMemo, useState } from "react";

/**
 * The few chart pieces /admin/analytics needs, drawn by hand (no chart
 * library on the site). One hue — violet, like the rest of the admin — for
 * every magnitude; status colours only for good / so-so / bad, always with a
 * word next to them.
 */

const nf = new Intl.NumberFormat("bg-BG");
export const fmt = (value: number) => nf.format(Math.round(value));

/** Area + line over time, with a hover crosshair and tooltip. */
export function TrendChart({
  points,
  metricLabel,
}: {
  points: { label: string; value: number; hint?: string }[];
  metricLabel: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const gradient = useId();
  const W = 800;
  const H = 220;
  const pad = { top: 16, right: 12, bottom: 28, left: 36 };
  const max = Math.max(1, ...points.map((p) => p.value));
  const niceMax = niceCeil(max);
  const innerW = W - pad.left - pad.right;
  const innerH = H - pad.top - pad.bottom;
  const x = (i: number) => pad.left + (points.length <= 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (v: number) => pad.top + innerH - (v / niceMax) * innerH;
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const area = points.length ? `${line} L${x(points.length - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z` : "";
  const ticks = [0, niceMax / 2, niceMax];
  const labelEvery = Math.max(1, Math.ceil(points.length / 8));

  const onMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * W;
    const i = Math.round(((px - pad.left) / innerW) * (points.length - 1));
    setHover(Math.min(points.length - 1, Math.max(0, i)));
  };

  const hp = hover != null ? points[hover] : null;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-56 w-full touch-none select-none"
        preserveAspectRatio="none"
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label={`${metricLabel} по време`}
      >
        <defs>
          <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="rgb(167 139 250)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="rgb(167 139 250)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={W - pad.right} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,0.07)" />
            <text x={pad.left - 8} y={y(t) + 4} textAnchor="end" className="fill-white/40 text-[11px]">
              {fmt(t)}
            </text>
          </g>
        ))}
        {points.map((p, i) =>
          i % labelEvery === 0 || i === points.length - 1 ? (
            <text key={p.label + i} x={x(i)} y={H - 8} textAnchor="middle" className="fill-white/40 text-[11px]">
              {p.label}
            </text>
          ) : null
        )}
        <path d={area} fill={`url(#${gradient})`} />
        <path d={line} fill="none" stroke="rgb(167 139 250)" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        {hover != null && hp && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.top} y2={y(0)} stroke="rgba(255,255,255,0.25)" vectorEffect="non-scaling-stroke" />
            <circle cx={x(hover)} cy={y(hp.value)} r={5} fill="rgb(167 139 250)" stroke="rgb(23 23 23)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          </g>
        )}
      </svg>
      {hover != null && hp && (
        <div
          className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border border-white/10 bg-neutral-900/95 px-3 py-2 text-xs shadow-xl"
          style={{ left: `${(x(hover) / W) * 100}%` }}
        >
          <p className="font-semibold text-foreground">{hp.label}</p>
          <p className="text-foreground/70 tabular-nums">
            {metricLabel}: <span className="font-semibold text-foreground">{fmt(hp.value)}</span>
          </p>
          {hp.hint && <p className="text-foreground/50">{hp.hint}</p>}
        </div>
      )}
    </div>
  );
}

function niceCeil(value: number) {
  if (value <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) if (step * pow >= value) return step * pow;
  return 10 * pow;
}

/** Horizontal bars, label left, value right; the bar is a share of the top value. */
export function BarList({
  items,
  total,
  empty = "Няма данни още.",
  limit = 8,
  format = fmt,
}: {
  items: { name: string; value: number; hint?: string; href?: string }[];
  total?: number;
  empty?: string;
  limit?: number;
  format?: (value: number) => string;
}) {
  const [open, setOpen] = useState(false);
  if (!items.length) return <p className="py-6 text-center text-sm text-foreground/45">{empty}</p>;
  const max = Math.max(1, ...items.map((i) => i.value));
  const shown = open ? items : items.slice(0, limit);
  return (
    <div>
      <ul className="space-y-1.5">
        {shown.map((item) => {
          const share = total ? item.value / Math.max(1, total) : null;
          return (
            <li key={item.name} className="group relative" title={item.hint}>
              <div className="absolute inset-y-0 left-0 rounded-md bg-violet-400/20 transition-colors group-hover:bg-violet-400/30" style={{ width: `${Math.max(2, (item.value / max) * 100)}%` }} />
              <div className="relative flex items-center justify-between gap-3 px-2.5 py-1.5 text-sm">
                {item.href ? (
                  <a href={item.href} className="min-w-0 truncate text-foreground/90 hover:underline">
                    {item.name}
                  </a>
                ) : (
                  <span className="min-w-0 truncate text-foreground/90">{item.name}</span>
                )}
                <span className="shrink-0 text-foreground tabular-nums">
                  {format(item.value)}
                  {share != null && <span className="ml-1.5 text-xs text-foreground/45">{Math.round(share * 100)}%</span>}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      {items.length > limit && (
        <button type="button" onClick={() => setOpen(!open)} className="mt-2 text-xs font-medium text-violet-300 hover:text-violet-200">
          {open ? "Покажи по-малко" : `Покажи всички (${items.length})`}
        </button>
      )}
    </div>
  );
}

/** 24 columns — sessions by hour of day. */
export function HourColumns({ hours }: { hours: number[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...hours);
  const peak = hours.indexOf(Math.max(...hours));
  return (
    <div>
      <div className="flex h-32 items-end gap-[2px]" onPointerLeave={() => setHover(null)}>
        {hours.map((value, hour) => (
          <div key={hour} className="relative flex h-full flex-1 items-end" onPointerEnter={() => setHover(hour)}>
            <div
              className={`w-full rounded-t-[4px] transition-colors ${hover === hour ? "bg-violet-300" : "bg-violet-400/60"}`}
              style={{ height: `${value ? Math.max(4, (value / max) * 100) : 1}%` }}
            />
            {hover === hour && (
              <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 -translate-x-1/2 rounded-md border border-white/10 bg-neutral-900/95 px-2 py-1 text-xs whitespace-nowrap shadow-xl">
                {String(hour).padStart(2, "0")}:00 – {String(hour).padStart(2, "0")}:59 · <span className="font-semibold">{fmt(value)}</span> сесии
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-foreground/40 tabular-nums">
        <span>00</span>
        <span>06</span>
        <span>12</span>
        <span>18</span>
        <span>23</span>
      </div>
      {hours.some(Boolean) && <p className="mt-2 text-xs text-foreground/55">Най-натоварено: {String(peak).padStart(2, "0")}:00–{String(peak + 1).padStart(2, "0")}:00 (българско време)</p>}
    </div>
  );
}

/** Funnel: each step's bar is a share of the first step, with the step-to-step drop. */
export function Funnel({ steps }: { steps: { name: string; value: number }[] }) {
  const first = Math.max(1, steps[0]?.value ?? 1);
  return (
    <ol className="space-y-3">
      {steps.map((step, i) => {
        const prev = i ? steps[i - 1].value : null;
        const kept = prev ? step.value / Math.max(1, prev) : null;
        return (
          <li key={step.name}>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
              <span className="text-foreground/85">
                <span className="mr-2 text-xs text-foreground/40 tabular-nums">{i + 1}</span>
                {step.name}
              </span>
              <span className="tabular-nums">
                <span className="font-semibold text-foreground">{fmt(step.value)}</span>
                <span className="ml-2 text-xs text-foreground/45">{Math.round((step.value / first) * 100)}%</span>
              </span>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-white/[0.05]">
              <div className="h-full rounded-full bg-violet-400/70" style={{ width: `${Math.max(step.value ? 1.5 : 0, (step.value / first) * 100)}%` }} />
            </div>
            {kept != null && <p className="mt-1 text-[11px] text-foreground/45">от предишната стъпка остават {Math.round(kept * 100)}%</p>}
          </li>
        );
      })}
    </ol>
  );
}

export type Status = "good" | "ok" | "bad" | null;
const STATUS: Record<Exclude<Status, null>, { label: string; cls: string; icon: string }> = {
  good: { label: "добре", cls: "border-emerald-400/30 bg-emerald-500/15 text-emerald-200", icon: "✓" },
  ok: { label: "средно", cls: "border-amber-400/30 bg-amber-500/15 text-amber-200", icon: "!" },
  bad: { label: "лошо", cls: "border-rose-400/30 bg-rose-500/15 text-rose-200", icon: "✕" },
};

export function StatusValue({ value, status, unit = "" }: { value: string; status: Status; unit?: string }) {
  if (!status) return <span className="text-foreground/35">—</span>;
  const s = STATUS[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs tabular-nums ${s.cls}`}>
      <span aria-hidden>{s.icon}</span>
      {value}
      {unit}
      <span className="sr-only">({s.label})</span>
    </span>
  );
}

/** Delta vs the previous period of the same length. */
export function Delta({ now, before }: { now: number; before: number }) {
  const text = useMemo(() => {
    if (!before && !now) return null;
    if (!before) return { label: "ново", up: true };
    const change = (now - before) / before;
    return { label: `${change >= 0 ? "+" : ""}${Math.round(change * 100)}%`, up: change >= 0 };
  }, [now, before]);
  if (!text) return null;
  return <span className={`text-xs font-medium tabular-nums ${text.up ? "text-emerald-300" : "text-rose-300"}`}>{text.up ? "▲" : "▼"} {text.label}</span>;
}
