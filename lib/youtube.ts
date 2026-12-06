/**
 * YouTube trailer links → video id, thumbnail and embed URL. The trailer is
 * shown as its thumbnail with a play button; YouTube's own player (≈1 MB of
 * JavaScript, an iframe that loads on page load) only loads on click.
 */

const ID = /^[A-Za-z0-9_-]{6,20}$/;

/** The video id from a watch / youtu.be / embed / shorts link, or null. */
export function youtubeId(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^(www\.|m\.)/, "");
    let id: string | null = null;
    if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0];
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      if (u.pathname === "/watch") id = u.searchParams.get("v");
      else {
        const [, kind, value] = u.pathname.split("/");
        if (kind === "embed" || kind === "shorts" || kind === "v") id = value;
      }
    }
    return id && ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

/**
 * maxres = 1280×720, sharp on the ~1100 px wide card; not every video has it
 * (YouTube then answers 404 with a 120×90 grey placeholder). hq = 480×360,
 * always there: the fallback (blurry when stretched, hence not the default).
 */
export function youtubeThumbnail(id: string, quality: "maxres" | "hq" = "maxres"): string {
  return `https://i.ytimg.com/vi/${id}/${quality}default.jpg`;
}

/** YouTube's "no such thumbnail" placeholder is 120 px wide. */
export function isYoutubePlaceholder(naturalWidth: number): boolean {
  return naturalWidth > 0 && naturalWidth <= 120;
}

/** The player, started right away (the viewer just clicked play). */
export function youtubeEmbedUrl(id: string): string {
  return `https://www.youtube.com/embed/${id}?autoplay=1&rel=0`;
}
