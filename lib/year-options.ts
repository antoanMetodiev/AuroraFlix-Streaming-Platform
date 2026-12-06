/**
 * The year filter's options on /movies and /series: only the years that have
 * titles (from the catalog), newest first. If that list is unavailable, every
 * year from now back to 1950, as before. A year already in the URL always
 * stays selectable. No imports: the node test runner loads it as it is.
 */
export function yearOptions(catalogYears: readonly string[], selected?: string, now = new Date()): string[] {
  const current = now.getFullYear();
  const base = catalogYears.length > 0 ? [...catalogYears] : Array.from({ length: current - 1950 + 1 }, (_, i) => String(current - i));
  if (selected && /^\d{4}$/.test(selected) && !base.includes(selected)) base.push(selected);
  return [...new Set(base)].sort((a, b) => Number(b) - Number(a));
}
