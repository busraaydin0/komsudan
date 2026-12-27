/** Veren sipariş kartı: metin ve kapı akışı yardımcıları (saf; istemci + test). */
import { dateAtNoonIstanbul } from "@/lib/capacity/istanbul";
import { halfUnitsToMachines } from "@/lib/laundryModel";
import type { AppointmentWindow, Order, OrderPhotoKind, PaymentStatus, WorkPhoto } from "@/lib/types";

/** Yarım-makine → "½", "1", "1½". */
export function formatMachines(halfUnits: number): string {
  const m = halfUnitsToMachines(halfUnits);
  const whole = Math.floor(m);
  const half = m - whole >= 0.5;
  if (!half) return String(whole);
  return whole === 0 ? "½" : `${whole}½`;
}

/** "2026-12-19" → "19 Ara Cmt". */
export function formatDayTr(isoDate: string): string {
  return dateAtNoonIstanbul(isoDate).toLocaleDateString("tr-TR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Europe/Istanbul",
  });
}

/** Randevu → "19 Ara Cmt 10:00–12:00". */
export function formatWindowTr(w: AppointmentWindow): string {
  return `${formatDayTr(w.date)} ${w.windowStart}–${w.windowEnd}`;
}

/**
 * Randevu yokken (liste ucu / eski kayıt) `slot` metni: "2026-12-22 15:00–18:00" → "22 Ara Sal 15:00–18:00".
 * ISO tarihle başlamayan eski metin olduğu gibi döner.
 */
export function formatSlotTr(slot: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})\s+(.+)$/.exec(slot.trim());
  return m ? `${formatDayTr(m[1])} ${m[2]}` : slot;
}

/**
 * Erteleme hakkı: ilk söz verilen günden en fazla 3 gün (72 sa; sunucu `delayOrderService` ile aynı kural).
 * Kalan gün sayısı 0–3.
 */
export function remainingDelayDays(original: string | null, current: string | null): number {
  if (!current) return 0;
  const used = Math.round((Date.parse(`${current}T12:00:00Z`) - Date.parse(`${original ?? current}T12:00:00Z`)) / 86_400_000);
  return Math.max(0, Math.min(3, 3 - (Number.isFinite(used) ? used : 0)));
}

/** Cevap süresi geri sayımı: "Cevap için 12 dk" / "1 sa 5 dk" / null (süre yok ya da geçti). */
export function respondCountdown(respondBy: string | null, now: number): string | null {
  if (!respondBy) return null;
  const left = Date.parse(respondBy) - now;
  if (!Number.isFinite(left)) return null;
  if (left <= 0) return "Cevap süresi doldu";
  const mins = Math.max(1, Math.ceil(left / 60_000));
  if (mins < 60) return `Cevap için ${mins} dk`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `Cevap için ${h} sa ${m} dk` : `Cevap için ${h} sa`;
}

export function paymentLabel(status: PaymentStatus): string | null {
  if (status === "authorized") return "Ödeme bloke";
  if (status === "captured") return "Tahsil edildi";
  return null;
}

export function hasPhotoKind(photos: WorkPhoto[], kind: OrderPhotoKind): boolean {
  return photos.some((p) => p.kind === kind);
}

export function lastPhotoId(photos: WorkPhoto[], kind: OrderPhotoKind): string | null {
  const hit = photos.filter((p) => p.kind === kind).at(-1);
  return hit?.id ?? null;
}

type DoorStage = "pickup" | "price_pending" | "summary_pending" | "pickup_code" | null;

/** `accepted` içindeki kapı alt aşaması. */
export function doorStage(order: Pick<Order, "status" | "pickupConfirmedAt" | "pickupSummaryApprovedAt" | "priceChange">): DoorStage {
  if (order.status !== "accepted") return null;
  if (!order.pickupConfirmedAt) return "pickup";
  if (order.priceChange === "pending") return "price_pending";
  if (!order.pickupSummaryApprovedAt) return "summary_pending";
  return "pickup_code";
}

/** Her açık kartta tek satırlık "Sıradaki adım" ipucu. */
export function providerNextStep(
  order: Pick<Order, "status" | "packageId" | "pickupConfirmedAt" | "pickupSummaryApprovedAt" | "priceChange"> &
    Partial<Pick<Order, "handoff">>,
): string | null {
  switch (order.status) {
    case "pending":
      return "Kabul et ya da reddet; süre dolarsa sipariş düşer";
    case "accepted": {
      const stage = doorStage(order);
      if (stage === "pickup") {
        return order.handoff === "customer_drops"
          ? "Müşteri çamaşırı kapına getirince fotoğraf çek, boyu doğrula"
          : "Alım saatinde kapıya git, fotoğraf çek, boyu doğrula";
      }
      if (stage === "price_pending") return "Müşterinin yeni boy onayı bekleniyor";
      if (stage === "summary_pending") return "Müşteri onayı bekleniyor";
      return "Müşteriden 4 haneli alım kodunu al";
    }
    case "dropped_off":
      return "Yıkamaya başlayınca bas";
    case "washing":
      return order.packageId === "tam" ? "Yıkama bitince ütüye geç" : "Yıkama bitince Hazır’a bas";
    case "ironing":
      return "Ütü bitince Hazır’a bas";
    case "ready":
      return "Teslimde fotoğraf + kod";
    case "admin_pending":
      return "Kodsuz teslim inceleniyor";
    default:
      return null;
  }
}
