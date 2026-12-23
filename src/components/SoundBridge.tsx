"use client";

import { useEffect } from "react";
import { playKey, playNotice, playTap, publishSoundPref, unlockSounds } from "@/lib/uiSound";

function isTapTarget(target: EventTarget | null) {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest("button, a, [role='button'], summary, select"));
}

/** İlk dokunuşta sesi açar; düğme, tuş ve bildirim seslerini çalar. */
export function SoundBridge() {
  useEffect(() => {
    publishSoundPref();
    const unlock = () => unlockSounds();
    const onClick = (event: MouseEvent) => {
      unlockSounds();
      if (isTapTarget(event.target)) playTap();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const el = event.target;
      if (!(el instanceof HTMLElement)) return;
      if (el.closest("input, textarea")) playKey();
    };
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "notice-sound") playNotice();
    };
    window.addEventListener("touchstart", unlock, { passive: true });
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("click", onClick);
    window.addEventListener("keydown", onKey);
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("touchstart", unlock);
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("click", onClick);
      window.removeEventListener("keydown", onKey);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
    };
  }, []);
  return null;
}
