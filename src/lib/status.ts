import type { UserRole } from "@/lib/db/auth";
import type { LaundryPackageId, OrderPackageId } from "./laundry/packages";

export type PackageId = LaundryPackageId;

export type OrderStatusId =
  | "pending"
  | "accepted"
  | "dropped_off"
  | "washing"
  | "ironing"
  | "ready"
  | "admin_pending"
  | "completed"
  | "rejected"
  | "cancelled"
  | "disputed";

export const ORDER_STATUSES: OrderStatusId[] = [
  "pending",
  "accepted",
  "dropped_off",
  "washing",
  "ironing",
  "ready",
  "admin_pending",
  "completed",
  "rejected",
  "cancelled",
  "disputed",
];

export const ALLOWED_TRANSITIONS: Record<OrderStatusId, OrderStatusId[]> = {
  pending: ["accepted", "rejected", "cancelled"],
  // accepted → rejected: veren, çamaşırı kapıdan almadan gerekçeli reddeder (BR-019 çıkış yolu).
  accepted: ["dropped_off", "cancelled", "rejected"],
  dropped_off: ["washing"],
  washing: ["ironing", "ready"],
  ironing: ["ready"],
  ready: ["completed", "admin_pending"],
  admin_pending: ["completed", "disputed", "ready"],
  completed: [],
  rejected: [],
  cancelled: [],
  // Admin kararı: verene öde (completed) ya da kodlu teslime dön (ready); itiraz geri çekilirse admin_pending.
  disputed: ["completed", "ready", "admin_pending"],
};

const TERMINAL_NEGATIVE: OrderStatusId[] = ["rejected", "cancelled", "disputed"];

export type StatusTone = "neutral" | "active" | "done" | "negative";

export type StatusMeta = {
  label: string;
  trackLabel: string;
  tone: StatusTone;
  badgeClass: string;
};

export const PENDING_CUSTOMER_HINT =
  "Talebin hizmet verene iletildi. Onay bekleniyor; süre dolarsa talep kendiliğinden düşer ve tutar iade edilir.";

/** Sipariş türüne göre tek cevap süresi (bildirimde iki süre birden yazmasın). */
/**
 * Sipariş verilince müşteriye giden bildirim. Hizmet veren çalışma saati dışındaysa cevap süresi
 * ilk çalışma anından başlar; o zaman "45 dakika" yerine son yanıt anı yazılır.
 */
export function pendingCustomerHint(express: boolean, respondBy?: string | null, now = Date.now()) {
  const minutes = express ? 15 : 45;
  const deadline = respondBy ? Date.parse(respondBy) : NaN;
  if (Number.isFinite(deadline) && deadline - now > (minutes + 5) * 60_000) {
    const at = new Date(deadline).toLocaleString("tr-TR", {
      timeZone: "Europe/Istanbul",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
    return `Talebin hizmet verene iletildi. Hizmet veren şu an çalışma saatinde değil; son yanıt anı ${at}. Yanıt gelmezse talep düşer ve tutar iade edilir.`;
  }
  return `Talebin hizmet verene iletildi. ${minutes} dakika içinde yanıt gelmezse talep düşer ve tutar iade edilir.`;
}
export const ACCEPTED_CUSTOMER_HINT = "Hizmet veren kabul etti";

export const STATUS_META: Record<OrderStatusId, StatusMeta> = {
  pending: {
    label: "Onay bekliyor",
    trackLabel: "Onay bekliyor",
    tone: "neutral",
    badgeClass: "bg-[var(--sand)] text-[var(--clay)]",
  },
  accepted: {
    label: "Kabul edildi",
    trackLabel: "Kabul edildi · alım bekleniyor",
    tone: "active",
    badgeClass: "bg-[color-mix(in_srgb,var(--teal)_14%,transparent)] text-[var(--teal)]",
  },
  dropped_off: {
    label: "Çamaşırın alındı",
    trackLabel: "Çamaşırın alındı",
    tone: "active",
    badgeClass: "bg-[color-mix(in_srgb,var(--teal)_14%,transparent)] text-[var(--teal)]",
  },
  washing: {
    label: "Yıkanıyor",
    trackLabel: "Yıkanıyor",
    tone: "active",
    badgeClass: "bg-[color-mix(in_srgb,var(--teal)_14%,transparent)] text-[var(--teal)]",
  },
  ironing: {
    label: "Ütüleniyor",
    trackLabel: "Ütüleniyor",
    tone: "active",
    badgeClass: "bg-[color-mix(in_srgb,var(--teal)_14%,transparent)] text-[var(--teal)]",
  },
  ready: {
    label: "Hazır",
    trackLabel: "Hazır, teslim al",
    tone: "active",
    badgeClass: "bg-[color-mix(in_srgb,var(--teal)_18%,transparent)] text-[var(--teal)]",
  },
  admin_pending: {
    label: "Admin onayı",
    trackLabel: "Hazır, teslim al",
    tone: "active",
    badgeClass: "bg-[color-mix(in_srgb,var(--teal)_18%,transparent)] text-[var(--teal)]",
  },
  completed: {
    label: "Bitti",
    trackLabel: "Teslim edildi",
    tone: "done",
    badgeClass: "bg-[var(--paper)] text-[var(--muted)]",
  },
  rejected: {
    label: "Reddedildi",
    trackLabel: "Reddedildi",
    tone: "negative",
    badgeClass: "bg-[var(--paper)] text-[var(--muted)]",
  },
  cancelled: {
    label: "İptal",
    trackLabel: "İptal",
    tone: "negative",
    badgeClass: "bg-[var(--paper)] text-[var(--muted)]",
  },
  disputed: {
    label: "İtirazlı",
    trackLabel: "İtiraz",
    tone: "negative",
    badgeClass: "bg-[var(--paper)] text-[var(--muted)]",
  },
};

export function isOrderStatus(value: string | null | undefined): value is OrderStatusId {
  return Boolean(value && (ORDER_STATUSES as string[]).includes(value));
}

export function statusMeta(status: OrderStatusId): StatusMeta {
  return STATUS_META[status];
}

export type StatusViewer = "customer" | "provider";

/** Hizmet veren gözünden farklı okunan durumlar (müşteri metni varsayılan). */
const PROVIDER_LABELS: Partial<Record<OrderStatusId, string>> = {
  dropped_off: "Teslim alındı",
};

export function statusLabel(status: OrderStatusId, viewer: StatusViewer = "customer"): string {
  if (viewer === "provider") return PROVIDER_LABELS[status] ?? STATUS_META[status].label;
  return STATUS_META[status].label;
}

export function statusBadgeClass(status: OrderStatusId): string {
  return STATUS_META[status].badgeClass;
}

/**
 * Provider masası: bir sonraki advance düğmesi metni (null = düğme yok).
 * `accepted` için tek geçerli eylem alım kodu: özet onayı/fiyat onayı beklenirken düğme yok (04-Y1).
 */
export function providerAdvanceLabel(
  status: OrderStatusId,
  packageId: PackageId,
  ctx: {
    needsPickupCode: boolean;
    pickupConfirmed: boolean;
    priceChangePending: boolean;
  },
): string | null {
  if (ctx.needsPickupCode) return "Alım kodu ile teslim al";
  if (status === "dropped_off") return "Yıkamaya geç";
  if (status === "washing") return packageId === "tam" ? "Ütüye geç" : "Hazır";
  if (status === "ironing") return "Hazır";
  return null;
}

/** Müşteri takip ekranı alt metni. */
export function customerStatusHint(status: OrderStatusId, reviewed = false): string {
  if (status === "pending") return PENDING_CUSTOMER_HINT;
  if (status === "accepted") return ACCEPTED_CUSTOMER_HINT;
  if (status === "ready") return "Hizmet veren kodu girince iş biter ve para geçer.";
  if (status === "admin_pending") {
    return "Kodsuz teslim bildirildi. İtiraz etmezsen süre dolunca teslim tamamlanır ve ödeme geçer.";
  }
  if (status === "disputed") return "İtirazın yönetimde; karar çıkana kadar ödeme bekletilir.";
  if (status === "completed") {
    return reviewed ? "Teslim bitti. Yorumun için teşekkürler." : "Teslim bitti. İstersen yorum ve fotoğraf bırak.";
  }
  return STATUS_META[status].trackLabel;
}

export type TransitionOpts = {
  packageId?: PackageId;
};

function packageAllowsTransition(from: OrderStatusId, to: OrderStatusId, packageId?: PackageId) {
  if (!packageId) return true;
  if (to === "ironing" && packageId !== "tam") return false;
  if (from === "washing" && to === "ready" && packageId === "tam") return false;
  if (from === "washing" && to === "ironing" && packageId !== "tam") return false;
  return true;
}

const PROVIDER_TARGETS: OrderStatusId[] = [
  "accepted",
  "rejected",
  "dropped_off",
  "washing",
  "ironing",
  "ready",
  "admin_pending",
];

/** Tek geçiş kapısı: grafik + paket + rol. */
export function canTransition(
  from: OrderStatusId,
  to: OrderStatusId,
  role: UserRole,
  opts?: TransitionOpts,
): boolean {
  if (!ALLOWED_TRANSITIONS[from]?.includes(to)) return false;
  if (!packageAllowsTransition(from, to, opts?.packageId)) return false;
  if (role === "admin") return true;
  if (to === "completed") return role === "provider";
  if (PROVIDER_TARGETS.includes(to)) return role === "provider";
  if (to === "cancelled" || to === "disputed") return role === "customer";
  if (to === "rejected") return role === "provider";
  return false;
}

export function nextOperationalStatus(
  current: OrderStatusId,
  packageId: PackageId,
): OrderStatusId | null {
  if (current === "accepted") return "dropped_off";
  if (current === "dropped_off") return "washing";
  if (current === "washing") return packageId === "tam" ? "ironing" : "ready";
  if (current === "ironing") return "ready";
  return null;
}

/** Ücretsiz iptal bağlamı: sipariş DTO'su (`Order`) da bu alanları taşır. */
export type CancelContext = {
  pickupConfirmedAt?: string | null;
  delayCount?: number | null;
};

/**
 * Müşterinin ücretsiz iptali (BR-019). Sunucu ve arayüz aynı kuralı kullanır:
 * - `pending`
 * - `accepted` ve kapı doğrulaması henüz yok (veren gelmedi / çamaşır alınmadı)
 * - `accepted` ve teslim tarihi ertelendi (çamaşır henüz kapıdan alınmadı)
 */
export function canCancel(status: OrderStatusId, ctx?: CancelContext) {
  if (status === "pending") return true;
  if (status !== "accepted") return false;
  if (!ctx?.pickupConfirmedAt) return true;
  return (ctx.delayCount ?? 0) > 0;
}

/** Ertelenmiş siparişte iptal düğmesi "Ücretsiz iptal (tarih değişti)" olur. */
export function isDelayFreeCancel(status: OrderStatusId, ctx?: CancelContext) {
  return status === "accepted" && (ctx?.delayCount ?? 0) > 0;
}

/** Veren reddi: bekleyen talep ya da kabul edilmiş ama kapıda doğrulanmamış sipariş. */
export function canProviderReject(status: OrderStatusId, ctx?: CancelContext) {
  if (status === "pending") return true;
  return status === "accepted" && !ctx?.pickupConfirmedAt;
}

export function canAddPhotos(status: OrderStatusId) {
  return status !== "pending" && !TERMINAL_NEGATIVE.includes(status) && status !== "completed";
}

export function canReview(status: OrderStatusId) {
  return status === "completed";
}

export function trackSteps(packageId: OrderPackageId): OrderStatusId[] {
  if (packageId === "tam") {
    return ["pending", "accepted", "dropped_off", "washing", "ironing", "ready", "completed"];
  }
  return ["pending", "accepted", "dropped_off", "washing", "ready", "completed"];
}

/** Takip çubuğunda hangi adım vurgulanır. */
export function trackHighlightStatus(status: OrderStatusId): OrderStatusId {
  if (status === "admin_pending") return "ready";
  if (TERMINAL_NEGATIVE.includes(status)) return "cancelled";
  return status;
}
