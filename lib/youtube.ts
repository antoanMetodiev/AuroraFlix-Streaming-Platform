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

/** hqdefault exists for every video (maxresdefault does not). */
export function youtubeThumbnail(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

/** The player, started right away (the viewer just clicked play). */
export function youtubeEmbedUrl(id: string): string {
  return `https://www.youtube.com/embed/${id}?autoplay=1&rel=0`;
}
