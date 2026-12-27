"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { backStack } from "@/lib/backStack";

function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}

/**
 * `open` iken telefonun geri tuşu (Android) / kaydırarak geri (iOS) `onBack`'i çağırır;
 * uygulamadan çıkmaz. Katman butonla kapanınca geçmiş kaydı da temizlenir.
 */
export function useBackClose(open: boolean, onBack: () => void) {
  const cb = useLatest(onBack);
  useEffect(() => {
    if (!open) return;
    return backStack().open(() => cb.current());
  }, [open, cb]);
}

/**
 * Sekme gibi alttaki katman: aynı render'da açılan iç katmanlardan (sohbet, sheet) önce
 * geçmişe yazılır; böylece geri tuşu önce içtekini kapatır.
 */
export function useBaseBackClose(open: boolean, onBack: () => void) {
  const cb = useLatest(onBack);
  useLayoutEffect(() => {
    if (!open) return;
    return backStack().open(() => cb.current());
  }, [open, cb]);
}
