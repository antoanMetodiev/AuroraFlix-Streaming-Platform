/**
 * Splits a ranked list into `count` endless poster columns (the homepage's
 * "Trending" showcase).
 *
 * With plenty of titles each column gets its own (#1, #4, #7… in the first).
 * With few — the homepage keeps only the top 7 — round-robin would leave a
 * column with one or two titles repeated over and over (the 3rd column was a
 * single poster). So then every column carries the whole list, each starting
 * at a different place, and is repeated until it holds at least
 * `minPerColumn` cards so it fills its height before looping.
 */
export function toPosterColumns<T>(items: T[], count: number, minPerColumn: number): T[][] {
  if (items.length === 0 || count <= 0) return [];
  const columnCount = Math.min(count, items.length);

  let columns: T[][];
  if (items.length >= columnCount * minPerColumn) {
    columns = Array.from({ length: columnCount }, () => [] as T[]);
    items.forEach((item, index) => columns[index % columnCount].push(item));
  } else {
    columns = Array.from({ length: columnCount }, (_, column) => {
      const offset = Math.round((column * items.length) / columnCount);
      return [...items.slice(offset), ...items.slice(0, offset)];
    });
  }

  return columns.map((column) => {
    const filled = [...column];
    while (filled.length < minPerColumn) filled.push(...column);
    return filled;
  });
}
