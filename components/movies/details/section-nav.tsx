"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "@/lib/i18n/locale-context";
import { slowScrollTo } from "@/lib/smooth-scroll";
import type { TranslationKey } from "@/lib/i18n/dictionary";

type Stop = { id: string; label: TranslationKey };

// A section counts as "current" once its top passes this share of the viewport.
const ACTIVE_LINE = 0.35;

/**
 * Side rail on the details page (desktop only): one dot per <NavSection>,
 * the current one lit up. Just the dots until hovered (then the names show),
 * so it fits the gutter each <NavSection> keeps free for it (xl:pr-10) and
 * never covers the controls at the right end of the section headings. Sections stream in late (facts, similar titles) or
 * render nothing at all, so the list is re-read whenever the page changes.
 */
/** A section that rendered something (not an empty wrapper), without measuring. */
export function hasRenderedContent(el: Pick<Element, "firstElementChild">): boolean {
  return el.firstElementChild !== null;
}

export function SectionNav() {
  const { t } = useTranslation();
  const [stops, setStops] = useState<Stop[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);

  // Which sections exist. They stream in late (facts, similar titles) or
  // render nothing at all, so the list is re-read when the page changes —
  // coalesced (300 ms): while the page loads and hydrates the DOM changes
  // hundreds of times. "Renders nothing" is read from the DOM tree
  // (hasRenderedContent), never from offsetHeight: that forced a layout of the
  // whole page on every rescan while it was still loading (2026-12-06).
  useEffect(() => {
    const readStops = () => {
      const next = Array.from(document.querySelectorAll<HTMLElement>("[data-nav-section]"))
        .filter(hasRenderedContent)
        .map((el) => ({ id: el.id, label: el.dataset.navSection as TranslationKey }));
      setStops((prev) =>
        prev.length === next.length && prev.every((stop, i) => stop.id === next[i].id) ? prev : next
      );
    };
    readStops();
    let rescan = 0;
    const observer = new MutationObserver(() => {
      window.clearTimeout(rescan);
      rescan = window.setTimeout(readStops, 300);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      window.clearTimeout(rescan);
      observer.disconnect();
    };
  }, []);

  // Which one is current, and whether the rail shows at all — both from
  // IntersectionObservers, with no scroll listener: measuring every section
  // (getBoundingClientRect) on each scroll frame forced the browser to finish
  // its pending style/layout work right there, a 60 ms hitch when a scroll
  // started at the top of the page.
  const stopIds = stops.map((stop) => stop.id).join(",");
  useEffect(() => {
    const ids = stopIds ? stopIds.split(",") : [];
    const sections = ids.map((id) => document.getElementById(id)).filter((el): el is HTMLElement => el !== null);
    if (sections.length === 0) return;

    // A section is current while it crosses a thin band ACTIVE_LINE down the
    // screen; between two sections the last one stays current.
    const crossing = new Set<string>();
    let footerInView = false;
    const pick = () => {
      // At the very bottom the last short sections can never reach the line.
      if (footerInView) return setActiveId(ids[ids.length - 1]);
      const current = ids.filter((id) => crossing.has(id)).pop();
      if (current) setActiveId(current);
    };
    const band = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) crossing.add(entry.target.id);
          else crossing.delete(entry.target.id);
        }
        pick();
      },
      { rootMargin: `-${ACTIVE_LINE * 100}% 0px -${100 - ACTIVE_LINE * 100 - 1}% 0px` }
    );
    sections.forEach((section) => band.observe(section));

    const footer = document.querySelector("footer");
    const bottom = new IntersectionObserver(([entry]) => {
      footerInView = entry.isIntersecting;
      pick();
    });
    if (footer) bottom.observe(footer);

    return () => {
      band.disconnect();
      bottom.disconnect();
    };
  }, [stopIds]);

  // Shown once the page is scrolled 30% of a screen down: a 1px marker there,
  // gone above the top of the screen = scrolled past it.
  const markerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const marker = markerRef.current;
    if (!marker) return;
    const observer = new IntersectionObserver(([entry]) =>
      setVisible(!entry.isIntersecting && entry.boundingClientRect.top < 0)
    );
    observer.observe(marker);
    return () => observer.disconnect();
  }, []);
  const marker = <div ref={markerRef} aria-hidden className="pointer-events-none absolute top-[30vh] left-0 h-px w-px" />;

  if (stops.length < 2) return marker;

  const activeIndex = Math.max(0, stops.findIndex((stop) => stop.id === activeId));

  return (
    <>
    {marker}
    <nav
      aria-label={t("sections.navLabel")}
      className={`group/nav fixed top-1/2 right-5 z-30 hidden -translate-y-1/2 transition-all duration-500 xl:block ${
        visible ? "translate-x-0 opacity-100" : "pointer-events-none translate-x-4 opacity-0"
      }`}
    >
      <ol className="relative flex flex-col gap-1 rounded-2xl py-2 pr-2 pl-3 transition-colors duration-300 group-hover/nav:bg-black/45 group-hover/nav:backdrop-blur-md">
        {/* Track + progress line behind the dots. */}
        <span aria-hidden className="absolute top-6 right-4 bottom-6 w-px bg-white/12" />
        <span
          aria-hidden
          className="accent-nav-line absolute top-6 right-4 w-px transition-[height] duration-500"
          style={{ height: `calc((100% - 3rem) * ${stops.length > 1 ? activeIndex / (stops.length - 1) : 0})` }}
        />

        {stops.map((stop) => {
          const active = stop.id === activeId;
          return (
            <li key={stop.id}>
              <a
                href={`#${stop.id}`}
                aria-current={active ? "true" : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  const target = document.getElementById(stop.id);
                  if (target) slowScrollTo(target);
                }}
                className="flex h-8 items-center justify-end gap-3"
              >
                <span
                  className={`rounded-full px-2.5 py-0.5 text-sm whitespace-nowrap transition-all duration-300 ${
                    active
                      ? "bg-white/10 font-medium text-foreground opacity-0 group-hover/nav:opacity-100"
                      : "text-foreground/60 opacity-0 group-hover/nav:opacity-100 hover:text-foreground"
                  }`}
                >
                  {t(stop.label)}
                </span>
                <span className="relative flex h-4 w-4 shrink-0 items-center justify-center">
                  <span
                    className={`rounded-full transition-all duration-300 ${
                      active
                        ? "h-2.5 w-2.5 bg-white shadow-[0_0_12px_rgba(255,255,255,0.8)]"
                        : "h-1.5 w-1.5 bg-white/40"
                    }`}
                  />
                </span>
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
    </>
  );
}
