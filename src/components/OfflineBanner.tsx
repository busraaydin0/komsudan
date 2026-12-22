"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

function subscribe(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/** Bağlantı koptuğunda üstte ince şerit; geri gelince gizlenir ve veriyi yeniler. */
export function OfflineBanner({ onOnline }: { onOnline?: () => void }) {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  const wasOffline = useRef(false);
  const cb = useRef(onOnline);
  useEffect(() => {
    cb.current = onOnline;
  }, [onOnline]);
  useEffect(() => {
    if (!online) wasOffline.current = true;
    else if (wasOffline.current) {
      wasOffline.current = false;
      cb.current?.();
    }
  }, [online]);

  if (online) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center px-4 pt-[max(0.5rem,env(safe-area-inset-top))]"
    >
      <p className="rounded-full bg-[var(--ink)] px-4 py-2 text-xs text-[var(--paper)] shadow-[var(--shadow-pop)]">
        Çevrimdışısın — bağlantı gelince yenilenecek
      </p>
    </div>
  );
}
