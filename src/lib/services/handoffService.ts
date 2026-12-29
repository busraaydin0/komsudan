import { generateHandoffPin } from "@/lib/handoff/codegen";
import {
  bumpHandoffAttempt,
  getHandoffCode,
  lockHandoffCode,
  markHandoffUsed,
  rotateHandoffCode,
  upsertHandoffCode,
  type HandoffKind,
} from "@/lib/db/handoffCodes";
import { getOrderRow, runOrderTx, updateOrderPickupSummaryApproved } from "@/lib/db/orders";
import type { AuthUser } from "@/lib/auth/types";
import { ApiError } from "@/lib/errors";
import { assertCustomerConsent, assertOrderVisible } from "@/lib/orders/orderAuth";
import { isOrderStatus } from "@/lib/status";
import { notifyHandoffCodeRotated } from "@/lib/services/notificationService";

export const HANDOFF_PIN_LEN = 4;
export const HANDOFF_MAX_ATTEMPTS = 5;
/** 3. tur hatalı denemede (toplam 15) kod kilitlenir; yeni kod üretilmez. */
export const HANDOFF_MAX_ROUNDS = 3;
/** Sipariş + kod türü başına dakikada en fazla deneme. */
export const HANDOFF_RATE_LIMIT = 5;
const HANDOFF_RATE_WINDOW_MS = 60_000;

export const HANDOFF_LOCKED_MESSAGE =
  "Kod kilitlendi; kodsuz teslim talebi aç veya destekle iletişime geç.";

const attemptLog = new Map<string, number[]>();

function assertRateLimit(orderId: string, kind: HandoffKind) {
  const key = `${orderId}:${kind}`;
  const nowMs = Date.now();
  const recent = (attemptLog.get(key) ?? []).filter((t) => nowMs - t < HANDOFF_RATE_WINDOW_MS);
  if (recent.length >= HANDOFF_RATE_LIMIT) {
    attemptLog.set(key, recent);
    throw new ApiError(429, "Çok fazla kod denemesi. Bir dakika sonra tekrar dene.", "RATE_LIMITED");
  }
  recent.push(nowMs);
  attemptLog.set(key, recent);
}

function digits(raw: string) {
  return raw.replace(/\D/g, "");
}

export function issueReturnHandoffCode(orderId: string) {
  upsertHandoffCode({ orderId, kind: "return", code: generateHandoffPin() });
}

/**
 * Alım kodu kabulde üretilir ve müşteriye hemen görünür (yol tarifiyle aynı anda).
 * Var olan kod korunur: müşterinin yolda öğrendiği kod, özet/fiyat onayında değişmez.
 * Kilitli veya kullanılmış kod yeniden üretilmez.
 */
export function activatePickupHandoffCode(orderId: string) {
  if (getHandoffCode(orderId, "pickup")) return;
  upsertHandoffCode({ orderId, kind: "pickup", code: generateHandoffPin() });
}

export function pickupHandoffActive(row: NonNullable<ReturnType<typeof getOrderRow>>) {
  // O8: iptal/red sonrası alım kodu gösterilmez; kod yalnız kapı aşamasında (accepted) geçerli.
  // Kod kabulden itibaren görünür; girilebilmesi için kapı fotoğrafı + özet onayı yine şart
  // (assertReadyForDroppedOff), yani erken görünmesi kapı kontrolünü atlatmaz.
  if (row.status !== "accepted") return false;
  if (row.price_change === "rejected") return false;
  const hc = getHandoffCode(row.id, "pickup");
  if (!hc || hc.locked || hc.used_at) return false;
  return true;
}

export function returnHandoffActive(row: NonNullable<ReturnType<typeof getOrderRow>>) {
  if (!isOrderStatus(row.status) || row.status !== "ready") return false;
  if (row.admin_hold) return false;
  const hc = getHandoffCode(row.id, "return");
  if (!hc || hc.locked || hc.used_at) return false;
  return true;
}

export function customerHandoffSecrets(row: NonNullable<ReturnType<typeof getOrderRow>>) {
  // Bu sürümden önce kabul edilmiş siparişlerde kod henüz yok: ilk görüntülemede üretilir.
  if (row.status === "accepted" && row.price_change !== "rejected") activatePickupHandoffCode(row.id);
  const pickup = pickupHandoffActive(row) ? getHandoffCode(row.id, "pickup")?.code ?? null : null;
  const ret = returnHandoffActive(row) ? getHandoffCode(row.id, "return")?.code ?? null : null;
  return { pickupHandoffCode: pickup, returnHandoffCode: ret };
}

export function approvePickupSummary(user: AuthUser, orderId: string) {
  const row = getOrderRow(orderId);
  assertOrderVisible(user, row);
  if (!row) throw new ApiError(404, "Sipariş yok.", "NOT_FOUND");
  assertCustomerConsent(user, row);
  if (row.status !== "accepted") {
    throw new ApiError(409, "Alım özeti yalnız kabul edilmiş siparişte onaylanır.", "INVALID_TRANSITION");
  }
  if (getHandoffCode(orderId, "pickup")?.used_at) {
    throw new ApiError(409, "Alım kodu zaten kullanıldı.", "INVALID_TRANSITION");
  }
  if (!row.pickup_confirmed_at) {
    throw new ApiError(409, "Kapı özeti henüz yok.", "INVALID_TRANSITION");
  }
  if (row.price_change === "pending") {
    throw new ApiError(409, "Önce fiyat değişikliğini onayla.", "INVALID_TRANSITION");
  }
  if (row.price_change === "rejected") {
    throw new ApiError(409, "Fiyat değişikliği reddedildi.", "INVALID_TRANSITION");
  }
  // Çift dokunuş / fiyat onayıyla zaten onaylandıysa mevcut kod korunur.
  const current = getHandoffCode(orderId, "pickup");
  if (row.pickup_summary_approved_at && current && !current.used_at && !current.locked) return orderId;
  const now = new Date().toISOString();
  runOrderTx(() => {
    updateOrderPickupSummaryApproved(orderId, now);
    activatePickupHandoffCode(orderId);
  });
  return orderId;
}

/**
 * Kodu doğrular ama "kullanıldı" işaretlemez: doğru kodda çağıran, `markHandoffUsed`'ı
 * durum + tahsil ile aynı transaction'da çalıştırır. Yanlış kodda sayaç transaction dışında artar
 * (hata fırlatıldığında geri alınmasın diye).
 */
export function checkHandoffPin(
  row: NonNullable<ReturnType<typeof getOrderRow>>,
  kind: HandoffKind,
  rawCode: string | undefined,
) {
  const hc = getHandoffCode(row.id, kind);
  if (!hc) throw new ApiError(409, "Kod henüz aktif değil.", "INVALID_TRANSITION");
  if (hc.locked) throw new ApiError(409, HANDOFF_LOCKED_MESSAGE, "CODE_LOCKED");
  if (hc.used_at) throw new ApiError(409, "Kod zaten kullanıldı.", "INVALID_TRANSITION");
  assertRateLimit(row.id, kind);

  const entered = digits(rawCode ?? "");
  if (entered.length === HANDOFF_PIN_LEN && entered === hc.code) return;

  const attempts = hc.attempts + 1;
  if (attempts >= HANDOFF_MAX_ATTEMPTS) {
    if ((hc.rotations ?? 0) + 1 >= HANDOFF_MAX_ROUNDS) {
      lockHandoffCode(row.id, kind, attempts);
      throw new ApiError(409, HANDOFF_LOCKED_MESSAGE, "CODE_LOCKED");
    }
    const fresh = generateHandoffPin();
    rotateHandoffCode(row.id, kind, fresh);
    notifyHandoffCodeRotated(row, kind, fresh);
    throw new ApiError(409, "Beş hatalı deneme. Yeni kod müşteriye iletildi.", "INVALID_CODE");
  }
  bumpHandoffAttempt(row.id, kind, attempts, false);
  throw new ApiError(409, `Kod uyuşmadı. Kalan: ${HANDOFF_MAX_ATTEMPTS - attempts}.`, "INVALID_CODE");
}

/** Doğrula + kullanıldı işaretle (tek başına kullanım; sipariş akışı `checkHandoffPin` kullanır). */
export function verifyHandoffPin(
  row: NonNullable<ReturnType<typeof getOrderRow>>,
  kind: HandoffKind,
  rawCode: string | undefined,
  enteredBy: string,
  now: string,
) {
  checkHandoffPin(row, kind, rawCode);
  markHandoffUsed(row.id, kind, enteredBy, now);
}
