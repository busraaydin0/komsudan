"use client";

import { useSyncExternalStore } from "react";
import { readJson, unwrapEnvelope } from "@/lib/http/client";
import type { AppNotification } from "./types";

/**
 * Tek bildirim kaynağı: TabBar, NoticeCenter, AppNotice ve Hesap aynı anda açık olsa da
 * /api/notifications sekme görünürken 6 sn'de bir, tek istekle çekilir.
 */
type Snapshot = { notifications: AppNotification[]; unread: number; ready: boolean };

const POLL_MS = 6000;
const EMPTY: Snapshot = { notifications: [], unread: 0, ready: false };

let snapshot: Snapshot = EMPTY;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let inflight: Promise<void> | null = null;

function emit(next: Snapshot) {
  snapshot = next;
  for (const fn of listeners) fn();
}

export function reloadNotifications(): Promise<void> {
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const data = unwrapEnvelope(
        await readJson<{
          data?: { notifications: AppNotification[]; unread: number };
          notifications?: AppNotification[];
          unread?: number;
        }>(await fetch("/api/notifications")),
      );
      emit({ notifications: data.notifications ?? [], unread: data.unread ?? 0, ready: true });
    } catch {
      emit({ notifications: [], unread: 0, ready: true });
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

function startTimer() {
  if (timer) return;
  timer = setInterval(() => {
    if (!document.hidden) void reloadNotifications();
  }, POLL_MS);
}

function stopTimer() {
  if (timer) clearInterval(timer);
  timer = null;
}

function onVisibility() {
  if (document.hidden) {
    stopTimer();
  } else {
    void reloadNotifications();
    startTimer();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    void reloadNotifications();
    if (!document.hidden) startTimer();
    document.addEventListener("visibilitychange", onVisibility);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stopTimer();
      document.removeEventListener("visibilitychange", onVisibility);
      snapshot = EMPTY;
    }
  };
}

export function useNotificationsStore() {
  const snap = useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => EMPTY,
  );
  return { ...snap, reload: reloadNotifications };
}
