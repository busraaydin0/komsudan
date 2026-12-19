import { getDeliveryOverrideByOrder, resolveDeliveryOverride } from "@/lib/db/deliveryOverride";
import {
  clearOrderAdminHold,
  getOrderRow,
  recordTransition,
  runOrderTx,
  updateOrderStatus,
} from "@/lib/db/orders";
import { ApiError } from "@/lib/errors";
import { isOrderStatus, type OrderStatusId } from "@/lib/status";
import { notifyStatusChange } from "@/lib/services/notificationService";
import { capturePayment } from "@/lib/services/paymentService";

type OverrideActor = { id: string | null; role: string };

const OVERRIDE_STATES: OrderStatusId[] = ["admin_pending", "disputed"];

function loadPendingOverride(orderId: string) {
  const row = getOrderRow(orderId);
  if (!row) throw new ApiError(404, "Sipariş yok.", "NOT_FOUND");
  const from = row.status;
  if (!isOrderStatus(from) || !OVERRIDE_STATES.includes(from)) {
    throw new ApiError(409, "Kodsuz teslim kararı bu aşamada verilemez.", "INVALID_TRANSITION");
  }
  const ov = getDeliveryOverrideByOrder(orderId);
  if (!ov || ov.status !== "pending") {
    throw new ApiError(409, "Bekleyen kodsuz teslim talebi yok.", "INVALID_TRANSITION");
  }
  return { row, from, ov };
}

/**
 * Kodsuz teslim onayı — tek transaction: talep kapanır, bekletme kalkar, sipariş tamamlanır, tahsil edilir.
 * Tamamlanma ve acil iade hesabı talebin açıldığı ana (`created_at`) göre yapılır, admin karar anına göre değil.
 */
export function approveOverrideCompletion(orderId: string, actor: OverrideActor, reason: string, now: string) {
  const { row, from, ov } = loadPendingOverride(orderId);
  const completedAt = ov.created_at;
  runOrderTx(() => {
    resolveDeliveryOverride(ov.id, "approved", actor.id ?? "system", reason, now);
    clearOrderAdminHold(orderId, now);
    updateOrderStatus({
      id: orderId,
      status: "completed",
      updatedAt: now,
      resetAttempts: true,
      paymentStatus: "captured",
      paidAt: completedAt,
    });
    recordTransition({
      orderId,
      fromStatus: from,
      toStatus: "completed",
      actorId: actor.id,
      actorRole: actor.role,
      note: `override:${reason}`.slice(0, 200),
      at: now,
    });
    capturePayment(orderId, completedAt);
  });
  notifyStatusChange({ row, from, next: "completed", actorId: actor.id ?? "system" });
}

/** Kodsuz teslim reddi — tek transaction: talep reddedilir, sipariş kodlu teslim için `ready`'e döner. */
export function rejectOverrideCompletion(orderId: string, actor: OverrideActor, reason: string, now: string) {
  const { from, ov } = loadPendingOverride(orderId);
  runOrderTx(() => {
    resolveDeliveryOverride(ov.id, "rejected", actor.id ?? "system", reason, now);
    clearOrderAdminHold(orderId, now);
    updateOrderStatus({ id: orderId, status: "ready", updatedAt: now });
    recordTransition({
      orderId,
      fromStatus: from,
      toStatus: "ready",
      actorId: actor.id,
      actorRole: actor.role,
      note: `override_rejected:${reason}`.slice(0, 200),
      at: now,
    });
  });
}
