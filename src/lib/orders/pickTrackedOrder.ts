/** Sipariş sekmesinde hangi kaydın açılacağı. Kullanıcının seçimi poll'da korunur (03-K3). */

const TERMINAL = new Set(["completed", "cancelled", "rejected", "disputed"]);

/**
 * Öncelik: `focusId` (yeni verilen sipariş / bildirim) → mevcut seçim → en yeni bekleyen
 * → hazır → açık → ilk kayıt.
 */
export function pickTrackedOrderId<T extends { id: string; status: string; createdAt?: string }>(
  orders: T[],
  currentId: string | null,
  focusId: string | null = null,
): string | null {
  if (focusId && orders.some((o) => o.id === focusId)) return focusId;
  if (currentId && orders.some((o) => o.id === currentId)) return currentId;
  const newest = (list: T[]) =>
    [...list].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))[0]?.id ?? null;
  const pending = newest(orders.filter((o) => o.status === "pending"));
  if (pending) return pending;
  const ready = newest(orders.filter((o) => o.status === "ready" || o.status === "admin_pending"));
  if (ready) return ready;
  const open = newest(orders.filter((o) => !TERMINAL.has(o.status)));
  if (open) return open;
  return orders[0]?.id ?? null;
}

/** Çipler: açık siparişler önde, sonra en yeni. */
export function sortOrdersForChips<T extends { status: string; createdAt?: string }>(orders: T[]): T[] {
  return [...orders].sort((a, b) => {
    const ta = TERMINAL.has(a.status) ? 1 : 0;
    const tb = TERMINAL.has(b.status) ? 1 : 0;
    if (ta !== tb) return ta - tb;
    return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
  });
}
