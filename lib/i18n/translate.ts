import { dictionary, GENRE_TRANSLATIONS, type Locale, type TranslationKey } from "./dictionary";

/** A UI string in the given language. */
export function translate(key: TranslationKey, locale: Locale): string {
  return dictionary[key][locale];
}

/** A genre name (the backend's English one, e.g. "Action") in the given language. */
export function genreLabel(genre: string, locale: Locale): string {
  return GENRE_TRANSLATIONS[genre]?.[locale] ?? genre;
}
