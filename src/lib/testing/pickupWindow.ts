import { db } from "@/lib/db/client";
import { isoDateInIstanbul } from "@/lib/capacity/istanbul";

/**
 * Yalnız testler: alım penceresini "şimdi" başlatır (O15 kapı kontrolü pencereden önce yapılamaz).
 * Sahte saatle (vi.useFakeTimers) de çalışır; randevu yoksa bir şey yapmaz.
 */
export function openPickupWindowNow(orderId: string) {
  const now = new Date(Date.now() - 60_000);
  const hhmm = now.toLocaleTimeString("en-GB", {
    timeZone: "Europe/Istanbul",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const [h, m] = hhmm.split(":").map(Number);
  const endMin = Math.min(h * 60 + m + 120, 23 * 60 + 59);
  const end = `${String(Math.floor(endMin / 60)).padStart(2, "0")}:${String(endMin % 60).padStart(2, "0")}`;
  db()
    .prepare(
      `UPDATE appointments SET date = ?, window_start = ?, window_end = ? WHERE order_id = ? AND kind = 'pickup'`,
    )
    .run(isoDateInIstanbul(now), hhmm, end, orderId);
}
