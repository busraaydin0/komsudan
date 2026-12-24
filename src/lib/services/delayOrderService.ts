import { addCalendarDaysIso, dateAtNoonIstanbul, isoDateInIstanbul } from "@/lib/capacity/istanbul";
import { moveAppointmentDate } from "@/lib/db/appointments";
import { getOrderRow, runOrderTx, setOriginalPromisedDate, updateOrderDelay } from "@/lib/db/orders";
import type { AuthUser } from "@/lib/auth/types";
import { ApiError } from "@/lib/errors";
import { assertOrderVisible, assertProviderAction } from "@/lib/orders/orderAuth";
import { isOrderStatus, type OrderStatusId } from "@/lib/status";
import { notifyOrderDelayed } from "./notificationService";

const MAX_DELAY_MS = 72 * 3_600_000;

function canDelayStatus(status: OrderStatusId) {
  return status === "accepted" || status === "dropped_off" || status === "washing" || status === "ironing" || status === "ready";
}

export function delayOrder(user: AuthUser, orderId: string, reason: string, extendHours: number) {
  const row = getOrderRow(orderId);
  assertOrderVisible(user, row);
  if (!row) throw new ApiError(404, "Sipariş yok.", "NOT_FOUND");
  assertProviderAction(user, row);
  if (!isOrderStatus(row.status) || !canDelayStatus(row.status)) {
    throw new ApiError(409, "Bu aşamada erteleme yok.", "INVALID_TRANSITION");
  }
  if (row.express) {
    throw new ApiError(409, "Acil siparişte teslim ertelenemez.", "EXPRESS_NO_DELAY");
  }
  const note = reason.trim();
  if (note.length < 3) {
    throw new ApiError(400, "Erteleme gerekçesi zorunlu.", "VALIDATION_ERROR");
  }
  if (!Number.isFinite(extendHours) || extendHours < 24 || extendHours > 72) {
    // Teslim gün bazlı: 24 saatten kısa erteleme tarihi değiştirmez.
    throw new ApiError(400, "Erteleme 24–72 saat arası olmalı.", "VALIDATION_ERROR");
  }
  const current = row.promised_delivery_date ?? row.estimated_delivery_date;
  if (!current) throw new ApiError(409, "Teslim tarihi henüz yok.", "INVALID_TRANSITION");

  const base = dateAtNoonIstanbul(current);
  const ms = Math.min(MAX_DELAY_MS, extendHours * 3_600_000);
  const nextDate = isoDateInIstanbul(new Date(base.getTime() + ms));
  // BR-019: toplam erteleme ilk söz verilen tarihten en fazla 72 saat (eskiden her çağrı +72 sa ekliyordu).
  const original = row.original_promised_date ?? current;
  const maxDate = addCalendarDaysIso(original, MAX_DELAY_MS / 86_400_000);
  if (nextDate > maxDate) {
    throw new ApiError(
      400,
      "Teslim, ilk söz verilen tarihten en fazla 72 saat (3 gün) ertelenebilir.",
      "DELAY_LIMIT",
    );
  }
  const now = new Date().toISOString();
  const delayCount = (row.delay_count ?? 0) + 1;

  runOrderTx(() => {
    setOriginalPromisedDate(orderId, original);
    updateOrderDelay({
      id: orderId,
      promisedDeliveryDate: nextDate,
      delayCount,
      updatedAt: now,
      cancelFreeHours: 72,
      reason: note.slice(0, 200),
    });
    // Teslim randevusu yeni güne taşınır (aynı saat penceresi).
    moveAppointmentDate(orderId, "delivery", nextDate);
  });

  notifyOrderDelayed(row, nextDate, note);
  return orderId;
}
