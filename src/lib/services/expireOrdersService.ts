import { getAppointment } from "@/lib/db/appointments";
import { safeEqual } from "@/lib/auth/safeEqual";
import { bumpExpiredCount } from "@/lib/db/providerStats";
import {
  getOrderRow,
  listAllOrderRows,
  recordTransition,
  runOrderTx,
  updateOrderCancelReason,
  updateOrderStatus,
} from "@/lib/db/orders";
import { parseAllocations } from "@/lib/db/providerCapacity";
import { getDeliveryOverrideByOrder } from "@/lib/db/deliveryOverride";
import { getOpenDisputeForOrder } from "@/lib/db/disputes";
import { pickupInstantIso } from "@/lib/scheduling/windows";
import { respondReminderAt } from "@/lib/scheduling/respondBy";
import { PICKUP_CUTOFF_MS } from "@/lib/scheduling/leadTimes";
import { releaseOrderCapacity } from "@/lib/services/capacityService";
import { buildProviderCalendar } from "@/lib/services/calendarService";
import { voidPayment } from "@/lib/services/paymentService";
import {
  notifyOrderExpired,
  notifyPickupNoShow,
  notifyRespondReminder,
} from "@/lib/services/notificationService";
import { approveOverrideCompletion } from "@/lib/services/overrideCompletion";
import { logger } from "@/lib/logger";
import { db } from "@/lib/db/client";

/** Kabul edilmiş ama alınmamış sipariş: alım penceresi bitişinden bu kadar sonra otomatik iptal. */
export const PROVIDER_NO_SHOW_GRACE_MS = 2 * 60 * 60 * 1000;

/** `respond_by`: verenin cevap süresi doldu (risk sayacı artar). `cutoff`: pencereye 1 saatten az kaldı. */
export type ExpireReason = "respond_by" | "cutoff";

function markReminderSent(orderId: string) {
  db().prepare(`UPDATE orders SET respond_reminder_sent = 1 WHERE id = ?`).run(orderId);
}

export function expireOne(orderId: string, now: string, reason: ExpireReason = "respond_by") {
  const row = getOrderRow(orderId);
  if (!row || row.status !== "pending") return false;

  runOrderTx(() => {
    updateOrderCancelReason(orderId, "expired", now);
    updateOrderStatus({
      id: orderId,
      status: "rejected",
      updatedAt: now,
      paymentStatus: "voided",
    });
    recordTransition({
      orderId,
      fromStatus: "pending",
      toStatus: "rejected",
      actorId: null,
      actorRole: "system",
      note: "expired",
      at: now,
    });
    releaseOrderCapacity(
      row.provider_id,
      parseAllocations(row.capacity_allocations),
      Boolean(row.express),
    );
    voidPayment(orderId, now);
    // Cutoff kaynaklı redde veren cevap süresini kullanmamış olabilir: risk sayacı artmaz.
    if (reason === "respond_by") bumpExpiredCount(row.provider_id);
  });

  const pickup = getAppointment(orderId, "pickup");
  const alternatives = pickup
    ? buildProviderCalendar(row.provider_id)
        .filter(
          (w) =>
            w.selectable &&
            w.date === pickup.date &&
            w.start === pickup.window_start &&
            w.end === pickup.window_end,
        )
        .length
    : 0;
  void alternatives;
  const altProviders = pickup ? findAlternativeProviders(pickup.date, pickup.window_start, pickup.window_end, row.provider_id) : [];
  notifyOrderExpired(row, altProviders);
  return true;
}

function findAlternativeProviders(date: string, start: string, end: string, excludeId: string) {
  const ids = db()
    .prepare(
      `SELECT p.id FROM providers p
       LEFT JOIN provider_profiles pr ON pr.user_id = p.id
       WHERE p.id != ? AND COALESCE(pr.suspended, 0) = 0`,
    )
    .all(excludeId) as { id: string }[];
  return ids
    .filter(({ id }) =>
      buildProviderCalendar(id).some(
        (w) => w.selectable && w.date === date && w.start === start && w.end === end,
      ),
    )
    .map((r) => r.id)
    .slice(0, 5);
}

export function shouldExpire(
  row: NonNullable<ReturnType<typeof getOrderRow>>,
  nowMs: number,
): ExpireReason | null {
  if (row.status !== "pending") return null;
  if (row.respond_by && nowMs > Date.parse(row.respond_by)) return "respond_by";
  const pickup = getAppointment(row.id, "pickup");
  if (pickup) {
    const start = pickupInstantIso(pickup.date, pickup.window_start).getTime();
    if (nowMs >= start - PICKUP_CUTOFF_MS) return "cutoff";
  }
  return null;
}

function pickupWindowEndMs(orderId: string): number | null {
  const pickup = getAppointment(orderId, "pickup");
  if (!pickup) return null;
  return pickupInstantIso(pickup.date, pickup.window_end).getTime();
}

/**
 * Alım penceresi + 2 sa geçti, çamaşır el değiştirmedi: ücretsiz iptal, rezerv serbest.
 * Kimin gelmediği alım yöntemine bağlı: müşteri bırakacaksa müşteri, yoksa hizmet veren.
 */
export function noShowReason(row: { pickup_confirmed_at: string | null; handoff?: string | null }) {
  if (row.pickup_confirmed_at) return "pickup_timeout" as const;
  return row.handoff === "customer_drops" ? ("customer_no_show" as const) : ("provider_no_show" as const);
}

function cancelNoShow(row: NonNullable<ReturnType<typeof getOrderRow>>, now: string) {
  const reason = noShowReason(row);
  runOrderTx(() => {
    updateOrderCancelReason(row.id, reason, now);
    updateOrderStatus({ id: row.id, status: "cancelled", updatedAt: now, paymentStatus: "voided" });
    recordTransition({
      orderId: row.id,
      fromStatus: "accepted",
      toStatus: "cancelled",
      actorId: null,
      actorRole: "system",
      note: reason,
      at: now,
    });
    releaseOrderCapacity(
      row.provider_id,
      parseAllocations(row.capacity_allocations),
      Boolean(row.express),
    );
    voidPayment(row.id, now);
  });
  notifyPickupNoShow(row, reason);
}

function maybeCancelNoShow(row: NonNullable<ReturnType<typeof getOrderRow>>, nowMs: number, now: string) {
  if (row.status !== "accepted") return false;
  const end = pickupWindowEndMs(row.id);
  if (end == null || nowMs < end + PROVIDER_NO_SHOW_GRACE_MS) return false;
  cancelNoShow(row, now);
  return true;
}

/** İtiraz süresi doldu, itiraz yok: kodsuz teslim otomatik onaylanır (tamamlanma = talep anı). */
function maybeAutoCompleteOverride(row: NonNullable<ReturnType<typeof getOrderRow>>, nowMs: number, now: string) {
  if (row.status !== "admin_pending" || !row.dispute_window_end) return false;
  if (nowMs <= Date.parse(row.dispute_window_end)) return false;
  if (getOpenDisputeForOrder(row.id)) return false;
  if (getDeliveryOverrideByOrder(row.id)?.status !== "pending") return false;
  try {
    approveOverrideCompletion(row.id, { id: null, role: "system" }, "itiraz süresi doldu", now);
    return true;
  } catch (e) {
    logger.error({ err: e, orderId: row.id }, "Kodsuz teslim otomatik tamamlanamadı.");
    return false;
  }
}

function maybeRemind(row: NonNullable<ReturnType<typeof getOrderRow>>, nowMs: number) {
  if (row.respond_reminder_sent || !row.respond_by) return;
  if (row.status !== "pending") return;
  const half = Date.parse(respondReminderAt(new Date(row.created_at), row.respond_by));
  if (nowMs < half) return;
  notifyRespondReminder(row);
  markReminderSent(row.id);
}

/**
 * Lazy cron: süresi dolan bekleyen talepleri reddeder, gelmeyen vereni iptal eder,
 * itirazsız kodsuz teslimi tamamlar. Değişen sipariş sayısını döner.
 */
export function expireStaleRequests(now = new Date()): number {
  const nowIso = now.toISOString();
  const nowMs = now.getTime();
  let n = 0;
  for (const row of listAllOrderRows()) {
    if (row.status === "accepted") {
      if (maybeCancelNoShow(row, nowMs, nowIso)) n += 1;
      continue;
    }
    if (row.status === "admin_pending") {
      if (maybeAutoCompleteOverride(row, nowMs, nowIso)) n += 1;
      continue;
    }
    if (row.status !== "pending") continue;
    maybeRemind(row, nowMs);
    const reason = shouldExpire(row, nowMs);
    if (reason && expireOne(row.id, nowIso, reason)) n += 1;
  }
  return n;
}

export function validateInternalExpireKey(req: Request) {
  const expected = process.env.INTERNAL_CRON_SECRET?.trim();
  if (!expected) return false;
  const header = req.headers.get("x-internal-key")?.trim() ?? "";
  return safeEqual(header, expected);
}
