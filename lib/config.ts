/**
 * The gateway URL every backend call goes through. Auto-picks the local
 * gateway while running `next dev` (NODE_ENV is "development" — Next.js sets
 * this itself, can't be toggled by hand) and the deployed one otherwise, so
 * nothing needs to be switched manually between local and cloud testing.
 * An explicit API_BASE_URL env var always wins (e.g. for staging).
 *
 * Deployed, the primary gateway is the Oracle VM behind the Cloudflare Tunnel
 * (origin.auroraflix.cloud); the Render gateway is the backup that
 * lib/gateway-fetch.ts falls back to when Oracle is unreachable.
 */
const isDev = process.env.NODE_ENV === "development";

export const API_BASE_URL =
  process.env.API_BASE_URL ?? (isDev ? "http://localhost:8080" : "https://origin.auroraflix.cloud");

/** Backup gateway (Render). Empty = no fallback (local dev). */
export const API_FALLBACK_URL =
  process.env.API_FALLBACK_URL ?? (isDev ? "" : "https://lumo-api-gateway.onrender.com");

// Same gateways, ws(s):// scheme — for the one thing that's a genuine direct
// browser-to-gateway connection instead of going through our own same-origin
// proxy (see lib/use-friend-request-socket.ts for why).
export const WS_BASE_URL = API_BASE_URL.replace(/^http/, "ws");
export const WS_FALLBACK_URL = API_FALLBACK_URL.replace(/^http/, "ws");
