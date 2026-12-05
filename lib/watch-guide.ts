/**
 * "Как да гледам … онлайн?" — a short paragraph on every details page.
 *
 * Why: the synopsis comes from TMDB and is word for word the same on every
 * site that streams the title (Filmizip, ZenoPlay, …), so Google has no
 * reason to prefer our page. This text is built from our own facts (BG audio
 * or subtitles, year, genres, cast, seasons) and answers the question people
 * actually type: "<title> онлайн бг субтитри / бг аудио".
 *
 * Pure (no imports) so it is unit-tested; the mobile app has the same text
 * in lib/screens/details/watch_guide.dart.
 */
export type WatchGuideInput = {
  title: string;
  originalTitle?: string | null;
  releaseDate?: string | null;
  /** Already translated, in order ("Ужаси", "Трилър"). */
  genres: string[];
  /** Up to the first few cast names, as shown on the page. */
  cast: string[];
  hasBgAudio?: boolean;
  /** Series only: how many seasons we have. */
  seasons?: number;
};

export type WatchGuide = { heading: string; text: string };

const MAX_CAST = 3;
const MAX_GENRES = 3;

function joinList(items: string[], and: string): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${and} ${items[items.length - 1]}`;
}

export function watchGuide(input: WatchGuideInput, type: "movie" | "series", locale: "bg" | "en"): WatchGuide {
  const title = input.title.trim();
  const original = input.originalTitle && input.originalTitle.trim() !== title ? input.originalTitle.trim() : null;
  const year = /^\d{4}/.test(input.releaseDate ?? "") ? input.releaseDate!.slice(0, 4) : null;
  const genres = [...new Set(input.genres.filter(Boolean))].slice(0, MAX_GENRES);
  const cast = [...new Set(input.cast.map((name) => name.trim()).filter(Boolean))].slice(0, MAX_CAST);
  const seasons = type === "series" && input.seasons && input.seasons > 0 ? input.seasons : null;

  if (locale === "en") {
    const kind = type === "movie" ? "movie" : "series";
    const parts = [
      `${title}${original ? ` (${original})` : ""} is a ${genres.length ? `${genres.join(", ").toLowerCase()} ` : ""}${kind}${year ? ` from ${year}` : ""}${cast.length ? ` starring ${joinList(cast, "and")}` : ""}.`,
      `On AuroraFlix you can watch it online for free${input.hasBgAudio ? " with Bulgarian audio (dub) and Bulgarian subtitles" : " with Bulgarian subtitles"}, in HD, on your phone, computer or TV.`,
    ];
    if (seasons) parts.push(`All ${seasons === 1 ? "episodes of the season" : `${seasons} seasons`} are listed above.`);
    parts.push("If a player doesn't start, pick another one from the list above the video.");
    return { heading: `How to watch ${title} online?`, text: parts.join(" ") };
  }

  const kind = type === "movie" ? "филм" : "сериал";
  const parts = [
    `${title}${original ? ` (${original})` : ""} е ${kind}${year ? ` от ${year} г.` : ""}${genres.length ? `, жанр ${joinList(genres, "и")}` : ""}${cast.length ? `, с участието на ${joinList(cast, "и")}` : ""}.`,
    `В AuroraFlix го гледаш онлайн безплатно${input.hasBgAudio ? " с БГ аудио (български дублаж) и БГ субтитри" : " с БГ субтитри"}, в HD качество, на телефон, компютър или телевизор.`,
  ];
  if (seasons) parts.push(seasons === 1 ? "Всички епизоди от сезона са подредени по-горе." : `Всички ${seasons} сезона и техните епизоди са подредени по-горе.`);
  parts.push("Ако един плейър не тръгва, избери друг от списъка над видеото.");
  return { heading: `Как да гледам ${title} онлайн?`, text: parts.join(" ") };
}
