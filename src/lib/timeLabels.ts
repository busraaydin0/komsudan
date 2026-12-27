import { ISTANBUL_TZ, isoDateInIstanbul } from "@/lib/capacity/istanbul";

/** Son `count` takvim ayı (yeni → eski), "YYYY-MM". Yönetim ay seçicisi için. */
export function recentMonths(current: string, count = 12): string[] {
  const [y, m] = current.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

function sameIstanbulDay(iso: string, now: Date) {
  return isoDateInIstanbul(new Date(iso)) === isoDateInIstanbul(now);
}

function hhmm(iso: string) {
  return new Date(iso).toLocaleTimeString("tr-TR", { timeZone: ISTANBUL_TZ, hour: "2-digit", minute: "2-digit" });
}

function dayMonth(iso: string) {
  return new Date(iso).toLocaleDateString("tr-TR", { timeZone: ISTANBUL_TZ, day: "numeric", month: "short" });
}

/** Mesaj balonu: bugünse "13:05", değilse "12 Ara 13:05" (İstanbul). */
export function messageStamp(iso: string, now = new Date()): string {
  return sameIstanbulDay(iso, now) ? hhmm(iso) : `${dayMonth(iso)} ${hhmm(iso)}`;
}

/** Konuşma listesi: bugünse saat, değilse "12 Ara" (İstanbul). */
export function threadStamp(iso: string, now = new Date()): string {
  return sameIstanbulDay(iso, now) ? hhmm(iso) : dayMonth(iso);
}
