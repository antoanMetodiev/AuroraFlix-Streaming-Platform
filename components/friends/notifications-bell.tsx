"use client";

import { NAV_BADGE, NAV_ICON_BUTTON, NAV_PANEL } from "@/components/layout/nav-styles";
import { BodyPortal, HeaderClickCatcher, useBelowSm } from "@/components/layout/header-portal";

import { useEffect, useState } from "react";
import { useUser } from "@/lib/auth";
import { Bell } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import dynamic from "next/dynamic";

// Opened from a notification only — loaded on that click, not with every page.
const UserProfileModal = dynamic(() => import("@/components/friends/user-profile-modal").then((mod) => mod.UserProfileModal), { ssr: false });
import { consumeNotifications, getNotificationCount, type FriendNotification } from "@/lib/friends";
import { subscribeFriendsEvent } from "@/lib/friends-events";
import { useTranslation } from "@/lib/i18n/locale-context";

type ProfileTarget = { clerkId: string; displayName: string | null; profileImageURL: string | null };

// No polling: the badge is driven by lib/friends-events (FriendsSocketManager),
// which also fires "socket_reconnected" after a dropped connection.

// A persistent log ("user X sent you a request", "user X accepted your
// request") distinct from FriendsNavButton's badge, which only ever
// reflects *currently pending* requests — the user needs to be told about
// these events even if they never open the friends modal at all. Opening
// this tray consumes (deletes) the notifications server-side.
export function NotificationsBell({ className = "" }: { className?: string }) {
  const { t } = useTranslation();
  const { isSignedIn } = useUser();
  const [isOpen, setIsOpen] = useState(false);
  const belowSm = useBelowSm();
  const [count, setCount] = useState(0);
  const [items, setItems] = useState<FriendNotification[] | null>(null);
  const [profile, setProfile] = useState<ProfileTarget | null>(null);

  useEffect(() => {
    if (!isSignedIn) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- a signed-out visitor has no notifications to be counting
      setCount(0);
      return;
    }

    let cancelled = false;
    getNotificationCount().then((next) => {
      if (!cancelled) setCount(next);
    });

    // Re-read the count on every friend event rather than incrementing by one:
    // not every event has a notification row behind it (a request being
    // withdrawn or a friendship being ended are pushes with nothing to read
    // later, and a withdrawn request also *removes* the row it left in this
    // bell), so counting events instead of asking meant a badge that drifted
    // upward and never came back down — showing "+2" over a tray that opened
    // empty, then reappearing on the next event.
    const unsubscribe = subscribeFriendsEvent(async () => {
      const next = await getNotificationCount();
      if (!cancelled) setCount(next);
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [isSignedIn]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  const handleOpen = async () => {
    setIsOpen(true);
    const consumed = await consumeNotifications();
    setItems(consumed);
    setCount(0);
  };

  const handleClose = () => {
    setIsOpen(false);
    setItems(null);
  };

  if (!isSignedIn) return null;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => (isOpen ? handleClose() : handleOpen())}
        aria-expanded={isOpen}
        aria-label={t("friends.notificationsAria")}
        className={`${NAV_ICON_BUTTON} ${className}`}
      >
        <Bell size={18} />
        {count > 0 && (
          <span className={NAV_BADGE}>
            +{count}
          </span>
        )}
      </button>

      {isOpen && <HeaderClickCatcher onClose={handleClose} />}

      {/* Phones: portalled out of the header island, see header-portal.tsx. */}
      <BodyPortal when={belowSm}>
      <div
        className={`${NAV_PANEL} fixed inset-x-3 top-[4.25rem] z-40 origin-top p-2 transition-all duration-200 ease-out sm:absolute sm:inset-x-auto sm:top-13 sm:right-0 sm:origin-top-right sm:w-80 ${
          isOpen ? "pointer-events-auto scale-100 opacity-100" : "pointer-events-none scale-95 opacity-0"
        }`}
      >
        {items === null ? (
          <p className="px-2 py-4 text-center text-sm text-foreground/50">{t("friends.notificationsLoading")}</p>
        ) : items.length === 0 ? (
          <p className="px-2 py-4 text-center text-sm text-foreground/50">{t("friends.notificationsEmpty")}</p>
        ) : (
          <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto">
            {items.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => setProfile({ clerkId: n.actorId, displayName: n.actorDisplayName, profileImageURL: n.actorProfileImageURL })}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition-colors duration-150 hover:bg-foreground/10"
                >
                  <Avatar src={n.actorProfileImageURL} name={n.actorDisplayName} size={28} />
                  <p className="min-w-0 flex-1 text-sm text-foreground/85">
                    <span className="font-semibold">{n.actorDisplayName || "?"}</span>{" "}
                    {n.type === "FRIEND_REQUEST"
                      ? t("friends.notifSentRequest")
                      : n.type === "FRIEND_REQUEST_ACCEPTED"
                        ? t("friends.notifAcceptedRequest")
                        : t("friends.notifDeclinedRequest")}
                  </p>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      </BodyPortal>

      {profile && (
        <UserProfileModal
          clerkId={profile.clerkId}
          displayName={profile.displayName}
          profileImageURL={profile.profileImageURL}
          onClose={() => setProfile(null)}
          onNavigate={handleClose}
        />
      )}
    </div>
  );
}
