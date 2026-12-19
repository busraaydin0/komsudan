/** Bekleyen talep, alım penceresine bu kadar kala otomatik düşer (cutoff). */
export const PICKUP_CUTOFF_MS = 60 * 60 * 1000;

/** Normal alımda bugünkü pencere başlangıcına en az bu kadar kalmalı. */
export const PICKUP_TODAY_LEAD_MS = 2 * 60 * 60 * 1000;

/**
 * Acil alımda pencere başlangıcına en az bu kadar kalmalı: 15 dk cevap + 60 dk cutoff.
 * Takvim (`calendarService`) ve sipariş oluşturma (`createLaundryOrder`) aynı sabiti kullanır.
 */
export const EXPRESS_TODAY_LEAD_MS = 75 * 60 * 1000;

/** Cevap süresi, alım cutoff'unu geçemez: min(respondBy, pickupStart − cutoff). */
export function capRespondBy(respondByIso: string, pickupStart: Date): string {
  const cap = pickupStart.getTime() - PICKUP_CUTOFF_MS;
  const raw = Date.parse(respondByIso);
  return new Date(Math.min(raw, cap)).toISOString();
}
