const ALL_TOPUP_METHODS = [
  { id: "kart", label: "Banka / kredi kartı", hint: "Simülasyon — anında bakiye" },
  { id: "havale", label: "Havale / EFT", hint: "Simülasyon — anında onay" },
  { id: "papara", label: "Papara", hint: "Simülasyon — anında bakiye" },
  { id: "hediye", label: "Hediye bakiyesi", hint: "Yalnız geliştirme: kod gerekmez" },
] as const;

export type TopupMethodId = (typeof ALL_TOPUP_METHODS)[number]["id"];

/** "Hediye bakiyesi" (kodsuz bedava bakiye) yalnız geliştirmede; production'da ne listede ne API'de. */
export const TOPUP_METHODS: readonly (typeof ALL_TOPUP_METHODS)[number][] =
  process.env.NODE_ENV === "production" ? ALL_TOPUP_METHODS.filter((m) => m.id !== "hediye") : ALL_TOPUP_METHODS;

export const TOPUP_PRESETS = [100, 250, 500, 1000] as const;

export const INSUFFICIENT_BALANCE_MESSAGE =
  "Bakiye yetersiz. Sipariş alınmadı. Hesap’tan yükleme yöntemi seçip bakiye ekle.";

export const PAYOUT_METHODS = [
  { id: "iban", label: "IBAN / havale", hint: "Simülasyon — anında çıkar" },
  { id: "papara", label: "Papara", hint: "Simülasyon — anında çıkar" },
] as const;

export type PayoutMethodId = (typeof PAYOUT_METHODS)[number]["id"];

export const INSUFFICIENT_PAYOUT_MESSAGE =
  "Çekim alınmadı. Bakiyen yetersiz; ya tüm çekilebilir tutarı çek ya da daha az yaz.";

/** Hizmet veren kazancının bekleyen → kullanılabilir süresi (K-007). */
export const PENDING_EARNING_WAIT_MS = 24 * 60 * 60 * 1000;

/** Prod’da her zaman 24 sa. Demo’da `WALLET_PENDING_WAIT_MS` saniye cinsinden kısaltabilir. */
export function pendingEarningWaitMs(): number {
  if (process.env.NODE_ENV === "production") return PENDING_EARNING_WAIT_MS;
  const raw = process.env.WALLET_PENDING_WAIT_MS?.trim();
  if (!raw) return PENDING_EARNING_WAIT_MS;
  const sec = Number(raw);
  if (!Number.isFinite(sec) || sec < 1) return PENDING_EARNING_WAIT_MS;
  return Math.round(sec) * 1000;
}
