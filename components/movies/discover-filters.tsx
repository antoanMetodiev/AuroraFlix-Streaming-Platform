"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, AudioLines, SlidersHorizontal, Sparkles, Tv, User, X } from "lucide-react";
import { FaFacebook, FaInstagram, FaTwitter, FaYoutube } from "react-icons/fa";
import { ModernSelect } from "@/components/ui/modern-select";
import { useIsAdmin } from "@/lib/use-admin";
import type { SubtitleSourceFilter } from "@/lib/subtitle-source";
import { Spinner } from "@/components/ui/loader";
import { FadeInImage } from "@/components/ui/fade-in-image";
import { suggestActors } from "@/lib/api-public";
import { setPendingActor } from "@/lib/actor-session";
import { tmdbImage } from "@/lib/tmdb";
import { TOP_NETWORKS } from "@/lib/networks";
import { calculateAge } from "@/lib/dates";
import { ALL_GENRES } from "@/lib/genres";
import { useTranslation } from "@/lib/i18n/locale-context";
import type { SortOption } from "@/lib/api";
import type { Actor } from "@/types/actor";
import { track } from "@/lib/analytics";
import { yearOptions as filterYears } from "@/lib/year-options";
import { ABOUT_SEARCH_ENABLED } from "@/lib/features";


const FALLBACK_ACTOR_IMAGE =
  "https://res.cloudinary.com/dxkloyfs1/image/upload/v1760304531/funny-surreal-dog-oil-painting-funny-surreal-pet-animal-dog-classic-oil-painting-bulldog-upper-class-aristocrat-121874909_q0dxgq.webp";

// Backend already ranks suggestions by name-match quality then TMDB
// popularity (see ActorRepository.suggestActors), so the best-known match
// for a query always lands first here — this just surfaces each actor's
// socials inline instead of making people open the actor page to find them.
const SOCIAL_LINKS = [
  { key: "instagramUsername", Icon: FaInstagram, href: (v: string) => `https://www.instagram.com/${v}`, hover: "hover:text-[#e1306c]" },
  { key: "twitterUsername", Icon: FaTwitter, href: (v: string) => `https://x.com/${v}`, hover: "hover:text-[#1d9bf0]" },
  { key: "facebookUsername", Icon: FaFacebook, href: (v: string) => `https://www.facebook.com/${v}`, hover: "hover:text-[#1877f2]" },
  { key: "youtubeChannel", Icon: FaYoutube, href: (v: string) => `https://www.youtube.com/${v}`, hover: "hover:text-[#ff0000]" },
] as const satisfies { key: keyof Actor; Icon: typeof FaInstagram; href: (value: string) => string; hover: string }[];

type Filters = { genre?: string; year?: string; actor?: string; about?: string; sort?: SortOption; bgAudio?: boolean; network?: string };

export function DiscoverFilters({
  type,
  years = [],
  genre,
  year,
  actor,
  about,
  sort,
  bgAudio,
  network,
  subs,
}: {
  type: "movies" | "series";
  /** Years that have titles, newest first (GET /get-movie-years | /get-series-years). */
  years?: string[];
  /** Admin only: list the titles whose subtitles are of this kind (?subs=). */
  subs?: SubtitleSourceFilter;
  genre?: string;
  year?: string;
  actor?: string;
  /** Search by description (?about=…), ranked by meaning. */
  about?: string;
  sort?: SortOption;
  /** Movies only: just the ones with a Bulgarian dub. */
  bgAudio?: boolean;
  /** Series only: one of TOP_NETWORKS (exact TMDB network name). */
  network?: string;
}) {
  const { t, genre: genreName } = useTranslation();
  const router = useRouter();
  const isAdmin = useIsAdmin();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [actorDraft, setActorDraft] = useState(actor ?? "");
  const [aboutDraft, setAboutDraft] = useState(about ?? "");
  const [suggestions, setSuggestions] = useState<Actor[]>([]);
  const [isSuggestOpen, setIsSuggestOpen] = useState(false);
  const [isSuggesting, setIsSuggesting] = useState(false);
  // The filtered-by actor, for their photo inside the field.
  const [selectedActor, setSelectedActor] = useState<Actor | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const actorFieldRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setActorDraft(actor ?? "");
  }, [actor]);

  // Picked from the suggestions we already have them; arriving with ?actor=
  // in the URL (a shared link, a reload) we look the name up once.
  useEffect(() => {
    if (!actor) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedActor(null);
      return;
    }
    if (selectedActor?.nameInRealLife === actor) return;

    const controller = new AbortController();
    suggestActors(type === "movies" ? "movie" : "series", actor, controller.signal)
      .then((results) => {
        const wanted = actor.toLocaleLowerCase();
        setSelectedActor(results.find((result) => result.nameInRealLife.toLocaleLowerCase() === wanted) ?? null);
      })
      .catch(() => {
        // aborted or network error — the field just keeps its plain icon
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actor, type]);

  const fieldActor = selectedActor && selectedActor.nameInRealLife === actorDraft ? selectedActor : null;
  const fieldActorImage = fieldActor
    ? fieldActor.imageURL
      ? tmdbImage(fieldActor.imageURL, "w342")
      : FALLBACK_ACTOR_IMAGE
    : null;

  useEffect(() => {
    if (!actorDraft.trim() || actorDraft === actor) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSuggestions([]);
      return;
    }

    const timeout = window.setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const results = await suggestActors(type === "movies" ? "movie" : "series", actorDraft, controller.signal);
        setSuggestions(results);
        setIsSuggestOpen(true);
        setIsSuggesting(false);
      } catch {
        // aborted or network error — ignore
      }
    }, 250);

    return () => window.clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actorDraft, type]);

  useEffect(() => {
    if (!isSuggestOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (actorFieldRef.current && !actorFieldRef.current.contains(event.target as Node)) setIsSuggestOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [isSuggestOpen]);

  const navigate = (next: Filters) => {
    const merged: Filters = { genre, year, actor, about, sort, bgAudio, network, ...next };
    const params = new URLSearchParams();
    if (merged.genre) params.set("genre", merged.genre);
    if (merged.year) params.set("year", merged.year);
    if (merged.actor) params.set("actor", merged.actor);
    if (merged.about) params.set("about", merged.about);
    if (merged.sort && merged.sort !== "newest") params.set("sort", merged.sort);
    if (merged.network) params.set("network", merged.network);

    // БГ аудио has its own page (/movies/bg-audio) — the other filters ride along.
    const path = merged.bgAudio ? `/${type}/bg-audio` : `/${type}`;
    const query = params.toString();
    track("filters_applied", { type, genre: merged.genre, year: merged.year, actor: merged.actor, about: merged.about, sort: merged.sort, network: merged.network, bg_audio: Boolean(merged.bgAudio) });
    router.push(query ? `${path}?${query}` : path);
  };

  const activeCount = [genre, year, actor, about, sort && sort !== "newest" ? sort : undefined, bgAudio, network].filter(Boolean).length;

  const sortOptions = [
    { value: "newest", label: t("filters.sortNewest") },
    { value: "top_rated", label: t("filters.sortTopRated") },
    { value: "oldest", label: t("filters.sortOldest") },
  ];

  const genreOptions = [
    { value: "", label: t("filters.allGenres") },
    ...ALL_GENRES.map((g) => ({ value: g, label: genreName(g) })),
  ];

  const yearOptions = [{ value: "", label: t("filters.allYears") }, ...filterYears(years, year).map((y) => ({ value: y, label: y }))];

  const submitAbout = () => {
    const clean = aboutDraft.split(/\s+/).filter(Boolean).join(" ").slice(0, 200);
    setAboutDraft(clean);
    navigate({ about: clean || undefined });
  };

  // Search by description: its own full-width row above the other filters.
  const aboutField = (
    <form
      role="search"
      data-about-search
      onSubmit={(event) => {
        event.preventDefault();
        submitAbout();
      }}
      className="relative flex w-full items-center"
    >
      <Sparkles size={15} className="pointer-events-none absolute left-4 z-10 text-foreground/40" />
      <input
        value={aboutDraft}
        onChange={(event) => setAboutDraft(event.target.value)}
        maxLength={200}
        enterKeyHint="search"
        aria-label={t("filters.about")}
        placeholder={t("filters.aboutPlaceholder")}
        className="w-full rounded-full border border-foreground/10 bg-foreground/5 py-2.5 pr-12 pl-10 text-sm text-foreground placeholder:text-foreground/35 backdrop-blur-md transition-all duration-300 outline-none focus-visible:border-transparent focus-visible:bg-foreground/10 focus-visible:shadow-[0_0_0_2px_#ffffff]"
      />
      <button
        type="submit"
        aria-label={t("filters.aboutSubmit")}
        className="absolute right-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-white text-neutral-900 transition-transform duration-200 hover:scale-105"
      >
        <ArrowRight size={15} />
      </button>
    </form>
  );

  const controls = (
    <>
      {/* Admin only: titles by where their subtitles came from. A separate
          list (the other filters don't apply to it), so it starts afresh. */}
      {isAdmin && (
        <ModernSelect
          value={subs ?? ""}
          options={[
            { value: "", label: "🛠 Субтитри: всички" },
            { value: "machine", label: "🛠 Само машинен превод" },
            { value: "local", label: "🛠 Преведени на VM-а (Opus)" },
            { value: "provider", label: "🛠 Само от доставчици" },
            { value: "cam", label: "🛠 Само CAM превод" },
            { value: "actors", label: "🛠 Преводи (актьори, заглавия) →" },
            { value: "users", label: "🛠 Потребители →" },
          ]}
          onChange={(value) => router.push(value === "actors" ? "/admin/actors" : value === "users" ? "/admin/users" : value ? `/${type}?subs=${value}` : `/${type}`)}
          className="w-full lg:w-auto"
        />
      )}
      <ModernSelect
        value={genre ?? ""}
        options={genreOptions}
        onChange={(value) => navigate({ genre: value || undefined })}
        className="w-full lg:w-auto"
      />
      <ModernSelect
        value={year ?? ""}
        options={yearOptions}
        onChange={(value) => navigate({ year: value || undefined })}
        className="w-full lg:w-auto"
      />
      <ModernSelect
        value={sort ?? "newest"}
        options={sortOptions}
        onChange={(value) => navigate({ sort: value as SortOption })}
        className="w-full lg:w-auto"
      />

      {/* Movies and series both carry the flag (series: zamunda.do.am's episodes). */}
      {(type === "movies" || type === "series") && (
        <button
          type="button"
          onClick={() => navigate({ bgAudio: !bgAudio })}
          aria-pressed={!!bgAudio}
          className={`flex w-full items-center justify-center gap-2 rounded-full border px-5 py-2.5 text-sm font-semibold backdrop-blur-md transition-all duration-300 lg:w-auto ${
            bgAudio
              ? "border-transparent bg-white text-neutral-900"
              : "border-foreground/10 bg-foreground/5 text-foreground/80 hover:border-foreground/25 hover:bg-foreground/10"
          }`}
        >
          <AudioLines size={15} />
          {t("filters.bgAudio")}
        </button>
      )}

      <div ref={actorFieldRef} className="relative w-full lg:w-56">
        <div className="relative flex items-center">
          {fieldActor && fieldActorImage ? (
            <span className="pointer-events-none absolute left-1.5 z-10 h-7 w-7 overflow-hidden rounded-full bg-foreground/10 ring-1 ring-foreground/15">
              <FadeInImage src={fieldActorImage} alt={fieldActor.nameInRealLife} sizes="28px" className="object-cover" />
            </span>
          ) : (
            <User size={15} className="pointer-events-none absolute left-4 z-10 text-foreground/40" />
          )}
          <input
            value={actorDraft}
            onChange={(event) => {
              setActorDraft(event.target.value);
              setIsSuggesting(!!event.target.value.trim());
              if (!event.target.value.trim()) navigate({ actor: undefined });
            }}
            onFocus={() => suggestions.length > 0 && setIsSuggestOpen(true)}
            placeholder={t("filters.actorPlaceholder")}
            className="w-full rounded-full border border-foreground/10 bg-foreground/5 py-2.5 pr-4 pl-10 text-sm text-foreground placeholder:text-foreground/35 backdrop-blur-md transition-all duration-300 outline-none focus-visible:border-transparent focus-visible:bg-foreground/10 focus-visible:shadow-[0_0_0_2px_#ffffff]"
          />
          {isSuggesting && <Spinner size={13} className="absolute right-4 border-foreground/25 border-t-foreground/70" />}
        </div>

        {isSuggestOpen && suggestions.length > 0 && (
          <div className="absolute top-full left-0 z-30 mt-1.5 max-h-96 w-full overflow-y-auto rounded-2xl border border-foreground/10 bg-surface p-1.5 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.45)] backdrop-blur-xl">
            {suggestions.map((suggestedActor, index) => {
              const age = calculateAge(suggestedActor.birthday);
              const image = suggestedActor.imageURL ? tmdbImage(suggestedActor.imageURL, "w342") : FALLBACK_ACTOR_IMAGE;
              const socials = SOCIAL_LINKS.filter((social) => suggestedActor[social.key]);

              const openActor = () => {
                setPendingActor(suggestedActor);
                setIsSuggestOpen(false);
                router.push(`/actors/${suggestedActor.id}`);
              };

              return (
                <div
                  key={suggestedActor.id}
                  className="group animate-card-in flex items-center gap-2 rounded-xl px-1.5 py-1.5 transition-colors duration-150 hover:bg-foreground/10"
                  style={{ animationDelay: `${Math.min(index, 8) * 35}ms`, animationDuration: "0.35s" }}
                >
                  <button
                    type="button"
                    onClick={openActor}
                    aria-label={suggestedActor.nameInRealLife}
                    className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full bg-foreground/10 ring-1 ring-foreground/15 transition-all duration-200 group-hover:scale-105 group-hover:ring-white/70"
                  >
                    {image && <FadeInImage src={image} alt={suggestedActor.nameInRealLife} sizes="36px" className="object-cover" />}
                  </button>

                  <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setActorDraft(suggestedActor.nameInRealLife);
                        setSelectedActor(suggestedActor);
                        setIsSuggestOpen(false);
                        navigate({ actor: suggestedActor.nameInRealLife });
                      }}
                      className="flex w-full min-w-0 flex-col items-start text-left"
                    >
                      <span className="w-full truncate text-sm font-medium text-foreground/90">{suggestedActor.nameInRealLife}</span>
                      {age && (
                        <span className="text-xs text-foreground/45">
                          {t("actor.age")} {age}
                        </span>
                      )}
                    </button>

                    {socials.length > 0 && (
                      <div className="flex items-center gap-2">
                        {socials.map(({ key, Icon, href, hover }) => (
                          <a
                            key={key}
                            href={href(suggestedActor[key] as string)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(event) => event.stopPropagation()}
                            className={`text-foreground/35 transition-colors duration-150 ${hover}`}
                          >
                            <Icon size={11} />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );

  return (
    <div className="mx-auto mt-6 w-[94%] sm:mt-10">
      {/* Always visible (phones too): the search people type a sentence into. */}
      {ABOUT_SEARCH_ENABLED && <div className="mb-3 lg:max-w-2xl">{aboutField}</div>}

      <div className="flex items-center gap-3 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          className={`flex items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-semibold backdrop-blur-md transition-all duration-300 ${
            mobileOpen
              ? "border-transparent bg-white text-neutral-900"
              : "border-foreground/10 bg-foreground/5 text-foreground/80 hover:border-foreground/25 hover:bg-foreground/10"
          }`}
        >
          <SlidersHorizontal size={15} />
          {t("filters.toggle")}
          {activeCount > 0 && (
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-foreground/25 text-[0.6875rem] font-bold">
              {activeCount}
            </span>
          )}
        </button>
      </div>

      <div className={`mt-3 flex-col gap-3 lg:mt-0 lg:flex lg:flex-row lg:flex-wrap lg:items-center ${mobileOpen ? "flex" : "hidden"}`}>
        {controls}
      </div>

      {/*
       * Series only: the ten networks with the most series in the catalog,
       * as logo tiles — always visible (on phones they scroll sideways),
       * since a logo is quicker to spot than a dropdown entry. Every logo is
       * drawn white on glass (brightness-0 invert: the TMDB logos come in all
       * colors, mostly dark) and gets its own colors back on hover and when
       * picked, on a white tile.
       */}
      {type === "series" && (
        <div className="mt-5">
          <p className="mb-2.5 flex items-center gap-2 text-xs font-semibold tracking-[0.08em] text-foreground/50 uppercase">
            <Tv size={14} />
            {t("facts.networks")}
          </p>
          <div className="-mx-4 overflow-x-auto px-4 pt-1 pb-2 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div role="group" aria-label={t("facts.networks")} className="grid w-max auto-cols-[7.5rem] grid-flow-col gap-2.5 sm:w-full sm:auto-cols-auto sm:grid-flow-row sm:grid-cols-5 lg:grid-cols-10">
              {TOP_NETWORKS.map((n) => {
                const isActive = network === n.name;
                return (
                  <button
                    key={n.tmdbId}
                    type="button"
                    onClick={() => navigate({ network: isActive ? undefined : n.name })}
                    aria-pressed={isActive}
                    aria-label={n.name}
                    title={n.name}
                    className={`group relative flex h-14 cursor-pointer items-center justify-center rounded-2xl border px-4 backdrop-blur-md transition-all duration-300 ${
                      isActive
                        ? "border-transparent bg-white shadow-[0_0_0_2px_rgba(56,189,248,0.9),0_10px_30px_-10px_rgba(56,189,248,0.7)]"
                        : "border-white/10 bg-gradient-to-b from-white/[0.07] to-white/[0.02] hover:-translate-y-0.5 hover:border-white/25 hover:from-white/[0.12] hover:to-white/[0.05]"
                    }`}
                  >
                    <span className="relative h-6 w-full">
                      <FadeInImage
                        src={tmdbImage(n.logo, "w300")!}
                        alt=""
                        sizes="120px"
                        className={`object-contain transition-all duration-300 ${
                          isActive
                            ? ""
                            : "opacity-70 brightness-0 invert group-hover:opacity-100 group-hover:brightness-100 group-hover:invert-0"
                        }`}
                      />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {activeCount > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {genre && (
            <FilterChip label={`${t("filters.genre")}: ${genreName(genre)}`} onRemove={() => navigate({ genre: undefined })} removeLabel={t("filters.removeFilter")} />
          )}
          {about && (
            <FilterChip
              label={`${t("filters.about")}: ${about}`}
              onRemove={() => {
                setAboutDraft("");
                navigate({ about: undefined });
              }}
              removeLabel={t("filters.removeFilter")}
            />
          )}
          {year && <FilterChip label={`${t("filters.year")}: ${year}`} onRemove={() => navigate({ year: undefined })} removeLabel={t("filters.removeFilter")} />}
          {actor && (
            <FilterChip
              label={`${t("filters.actor")}: ${actor}`}
              onRemove={() => {
                setActorDraft("");
                navigate({ actor: undefined });
              }}
              removeLabel={t("filters.removeFilter")}
            />
          )}
          {bgAudio && <FilterChip label={t("filters.bgAudio")} onRemove={() => navigate({ bgAudio: false })} removeLabel={t("filters.removeFilter")} />}
          {network && (
            <FilterChip label={`${t("facts.networks")}: ${network}`} onRemove={() => navigate({ network: undefined })} removeLabel={t("filters.removeFilter")} />
          )}
          {sort && sort !== "newest" && (
            <FilterChip
              label={sort === "top_rated" ? t("filters.sortTopRated") : t("filters.sortOldest")}
              onRemove={() => navigate({ sort: "newest" })}
              removeLabel={t("filters.removeFilter")}
            />
          )}

          <button
            type="button"
            onClick={() => {
              setActorDraft("");
              router.push(`/${type}`);
            }}
            className="text-xs font-semibold text-foreground/50 underline-offset-4 transition-colors hover:text-foreground hover:underline"
          >
            {t("filters.clearAll")}
          </button>
        </div>
      )}
    </div>
  );
}

function FilterChip({ label, onRemove, removeLabel }: { label: string; onRemove: () => void; removeLabel: string }) {
  return (
    <span className="flex items-center gap-1.5 rounded-full border border-foreground/10 bg-foreground/5 py-1.5 pr-2 pl-3.5 text-xs font-medium text-foreground/80 backdrop-blur-md">
      {label}
      <button
        type="button"
        onClick={onRemove}
        aria-label={removeLabel}
        className="flex h-5 w-5 items-center justify-center rounded-full text-foreground/50 transition-colors hover:bg-foreground/15 hover:text-foreground"
      >
        <X size={12} />
      </button>
    </span>
  );
}
