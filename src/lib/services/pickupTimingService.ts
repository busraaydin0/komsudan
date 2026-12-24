import { getAppointment } from "@/lib/db/appointments";
import type { OrderRow } from "@/lib/db/orders";
import { formatDeliveryDayTr, isoDateInIstanbul } from "@/lib/capacity/istanbul";
import { pickupInstantIso } from "@/lib/scheduling/windows";
import { ApiError } from "@/lib/errors";

/**
 * Hizmet veren kapıya pencereden biraz erken varabilir. Varsayılan 30 dk;
 * demo/sunum için `PICKUP_EARLY_MINUTES` ile genişletilebilir (production'da dokunma).
 */
export function pickupEarlyMs(): number {
  const raw = Number(process.env.PICKUP_EARLY_MINUTES);
  const minutes = Number.isFinite(raw) && raw >= 0 ? Math.min(raw, 24 * 60) : 30;
  return minutes * 60_000;
}

function hhmm(d: Date) {
  return d.toLocaleTimeString("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" });
}

/** Kapı kontrolünün açıldığı an (ISO); randevu yoksa null. Arayüz düğmeyi buna göre açar. */
export function pickupOpensAtIso(pickup: { date: string; windowStart: string } | null): string | null {
  if (!pickup) return null;
  return new Date(pickupInstantIso(pickup.date, pickup.windowStart).getTime() - pickupEarlyMs()).toISOString();
}

/** Kapı kontrolü / alım kodu alım penceresi başlamadan yapılamaz (O15). Randevusuz eski satırlar serbest. */
export function assertPickupWindowStarted(row: Pick<OrderRow, "id">, nowMs = Date.now()) {
  const appt = getAppointment(row.id, "pickup");
  if (!appt) return;
  const start = pickupInstantIso(appt.date, appt.window_start).getTime();
  const earliest = start - pickupEarlyMs();
  if (nowMs >= earliest) return;
  const label = `${formatDeliveryDayTr(appt.date)} ${appt.window_start}–${appt.window_end}`;
  throw new ApiError(
    409,
    `Alım penceresi henüz başlamadı (${label}). Kapı kontrolü en erken ${hhmm(new Date(earliest))} itibarıyla yapılabilir.`,
    "PICKUP_TOO_EARLY",
  );
}

/** Kodsuz teslim, teslim gününden önce bildirilemez (O15). */
export function assertDeliveryDayReached(
  row: Pick<OrderRow, "id" | "promised_delivery_date">,
  nowMs = Date.now(),
) {
  const day = getAppointment(row.id, "delivery")?.date ?? row.promised_delivery_date;
  if (!day) return;
  if (isoDateInIstanbul(new Date(nowMs)) >= day) return;
  throw new ApiError(
    409,
    `Kodsuz teslim, teslim gününden (${formatDeliveryDayTr(day)}) önce bildirilemez. Müşteriyle mesajlaşıp teslim kodunu al.`,
    "DELIVERY_TOO_EARLY",
  );
}
