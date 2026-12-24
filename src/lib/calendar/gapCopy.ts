/** Takvim boş/kilitli durumları — müşteriye neden. */

export const CALENDAR_COPY = {
  closed: "Bu gün çalışmıyor",
  full: "Bu veren bugün dolu",
  expressNone: "Acil için bugün uygun pencere yok",
  size: "Seçtiğin boy bu günlere sığmıyor",
  leadToday: "Bugünkü alım en az 2 saat önceden seçilir (acil alımda 75 dk)",
  pickupFirst: "Önce alım penceresi seç",
  noDelivery: "Bu alım için 14 gün içinde teslim penceresi yok",
  expressNoDelivery: "Acil teslim için 24 saat içinde uygun teslim penceresi yok",
  expressTodayNone: "Bugün acil alım için uygun pencere kalmadı. Acil teslim yarın sabah yeniden seçilebilir.",
} as const;
