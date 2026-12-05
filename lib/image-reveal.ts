/**
 * Blur-up for lazy images (lib/use-image-reveal.ts), like Instagram: a tiny,
 * blurred copy of the picture first, then the sharp one fades in over it.
 * No imports: the node test runner loads this file as it is.
 */

/** The tiny copy: TMDB's smallest size (~3–7 KB). Null for other hosts. */
export function blurThumb(src: string | null | undefined): string | null {
  if (!src) return null;
  const match = /^(https:\/\/image\.tmdb\.org\/t\/p\/)[a-z0-9]+(\/.+)$/.exec(src);
  return match ? `${match[1]}w92${match[2]}` : null;
}

/**
 * Pictures already shown sharp in this tab: they appear at once next time
 * (a revisit, going back) instead of replaying the blur. Kept in
 * sessionStorage so a reload remembers them too; capped, oldest dropped.
 */
export class SeenImages {
  private readonly urls: string[];
  private readonly set: Set<string>;
  private readonly cap: number;
  private readonly storage: Pick<Storage, "getItem" | "setItem"> | null;
  private readonly key = "aurora_seen_images";

  constructor(cap = 1500, storage: Pick<Storage, "getItem" | "setItem"> | null = null) {
    this.cap = cap;
    this.storage = storage;
    const key = this.key;
    let saved: string[] = [];
    try {
      saved = JSON.parse(storage?.getItem(key) ?? "[]");
    } catch {
      saved = [];
    }
    this.urls = Array.isArray(saved) ? saved.filter((url) => typeof url === "string").slice(-cap) : [];
    this.set = new Set(this.urls);
  }

  has(url: string) {
    return this.set.has(url);
  }

  add(url: string) {
    if (this.set.has(url)) return;
    this.set.add(url);
    this.urls.push(url);
    while (this.urls.length > this.cap) this.set.delete(this.urls.shift()!);
    try {
      this.storage?.setItem(this.key, JSON.stringify(this.urls));
    } catch {
      // full or blocked storage: remembering only in memory is fine
    }
  }
}
