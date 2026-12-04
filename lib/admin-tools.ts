/**
 * The admin's on/off switch for all admin tools on the public site (the
 * gateway badge, subtitle/BG-audio notes, the takedown bar, catalog badges,
 * the admin filters). Off means nothing admin is fetched at all — not even
 * /api/admin/me: lib/use-admin.ts then answers "not admin" without asking.
 *
 * Kept in localStorage (per browser). So the switch can still be shown while
 * off, the Clerk user id last confirmed as admin is remembered too; that only
 * decides whether a small switch is drawn — every /api/admin route still
 * checks the caller on the server.
 *
 * No imports: the node test runner loads it as it is.
 */
export const TOOLS_KEY = "aurora_admin_tools";
export const ADMIN_USER_KEY = "aurora_admin_user";

export type KeyValueStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const listeners = new Set<() => void>();

function storage(): KeyValueStore | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** On unless switched off. */
export function adminToolsEnabled(store: KeyValueStore | null = storage()): boolean {
  return store?.getItem(TOOLS_KEY) !== "off";
}

export function setAdminToolsEnabled(on: boolean, store: KeyValueStore | null = storage()) {
  if (!store) return;
  if (on) store.removeItem(TOOLS_KEY);
  else store.setItem(TOOLS_KEY, "off");
  for (const listener of listeners) listener();
}

/** Whether this user was last confirmed as admin in this browser. */
export function rememberedAdmin(userId: string | undefined, store: KeyValueStore | null = storage()): boolean {
  return Boolean(userId) && store?.getItem(ADMIN_USER_KEY) === userId;
}

export function rememberAdmin(userId: string, admin: boolean, store: KeyValueStore | null = storage()) {
  if (!store) return;
  if (admin) store.setItem(ADMIN_USER_KEY, userId);
  else if (store.getItem(ADMIN_USER_KEY) === userId) store.removeItem(ADMIN_USER_KEY);
  for (const listener of listeners) listener();
}

/** For useSyncExternalStore: this tab's switches and other tabs' (storage event). */
export function subscribeAdminTools(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === TOOLS_KEY || event.key === ADMIN_USER_KEY) listener();
  };
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}
