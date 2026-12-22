import type { AuthUser } from "@/lib/auth/types";
import { getNotificationPrefsRaw, setNotificationPrefsRaw } from "@/lib/db/userControls";
import { DEFAULT_NOTIFICATION_PREFS, NOTIFICATION_TYPE_PREF, type NotificationPrefs } from "@/lib/userControls";

function parsePrefs(raw: string | null): NotificationPrefs {
  if (!raw) return { ...DEFAULT_NOTIFICATION_PREFS };
  try {
    const value = JSON.parse(raw) as Partial<Record<keyof NotificationPrefs, unknown>>;
    const out = { ...DEFAULT_NOTIFICATION_PREFS };
    for (const key of Object.keys(out) as (keyof NotificationPrefs)[]) {
      if (typeof value[key] === "boolean") out[key] = value[key] as boolean;
    }
    return out;
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
}

export function getNotificationPrefs(userId: string): NotificationPrefs {
  return parsePrefs(getNotificationPrefsRaw(userId));
}

export function updateNotificationPrefs(user: AuthUser, patch: Partial<NotificationPrefs>): NotificationPrefs {
  const next = { ...getNotificationPrefs(user.id), ...patch };
  setNotificationPrefsRaw(user.id, JSON.stringify(next));
  return next;
}

/** Kritik türler (teslim kodu vb.) tercihe bakmadan gider. */
export function allowsNotification(userId: string, type: string): boolean {
  const key = NOTIFICATION_TYPE_PREF[type];
  if (!key) return true;
  return getNotificationPrefs(userId)[key];
}
