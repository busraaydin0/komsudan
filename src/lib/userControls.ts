/** İstemci + sunucu ortak sabitleri: şikâyet nedenleri, bildirim tercihleri, tema. */

export const REPORT_REASONS = ["kotu_hizmet", "kayip_hasar", "uygunsuz_davranis", "dolandiricilik", "diger"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export type ReportStatus = "open" | "reviewed" | "dismissed";

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  kotu_hizmet: "Kötü hizmet",
  kayip_hasar: "Kayıp veya hasar",
  uygunsuz_davranis: "Uygunsuz davranış",
  dolandiricilik: "Dolandırıcılık şüphesi",
  diger: "Diğer",
};

export type NotificationPrefs = {
  orderUpdates: boolean;
  messages: boolean;
  reminders: boolean;
  marketing: boolean;
};

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  orderUpdates: true,
  messages: true,
  reminders: true,
  marketing: true,
};

export const NOTIFICATION_PREF_LABELS: Record<keyof NotificationPrefs, { title: string; hint: string }> = {
  orderUpdates: { title: "Sipariş durumları", hint: "Kabul, hazır, tamamlandı" },
  messages: { title: "Mesajlar", hint: "Sipariş yazışmasında yeni mesaj" },
  reminders: { title: "Hatırlatmalar", hint: "Yanıt süresi hatırlatması" },
  marketing: { title: "Öneriler", hint: "Yakındaki komşular ve kampanyalar" },
};

/**
 * Tercihle susturulabilen türler. Listede olmayan her tür kritiktir ve her zaman gider
 * (teslim/alım kodu, iptal, red, süre dolumu, gecikme, kodsuz teslim, itiraz, yeni sipariş).
 */
export const NOTIFICATION_TYPE_PREF: Record<string, keyof NotificationPrefs> = {
  order_accepted: "orderUpdates",
  order_ready: "orderUpdates",
  order_completed: "orderUpdates",
  order_message: "messages",
  order_respond_reminder: "reminders",
  nudge: "marketing",
};

export type ThemeChoice = "system" | "light" | "dark";
export const THEME_STORAGE_KEY = "komsu_theme";
