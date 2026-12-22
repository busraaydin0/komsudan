import { insertDeliveryOverride, getDeliveryOverrideByOrder } from "@/lib/db/deliveryOverride";
import { getOpenDisputeForOrder } from "@/lib/db/disputes";
import { getOrderRow, runOrderTx, setOrderAdminHold } from "@/lib/db/orders";
import type { AuthUser } from "@/lib/auth/types";
import { ApiError } from "@/lib/errors";
import { assertOrderVisible, assertProviderAction } from "@/lib/orders/orderAuth";
import { isOrderStatus } from "@/lib/status";
import { photosForOrder } from "@/lib/services/photoService";
import { assertDeliveryDayReached } from "@/lib/services/pickupTimingService";
import { notifyDeliveryOverrideOpened } from "@/lib/services/notificationService";
import { assertSuperAdmin } from "@/lib/auth/superAdmin";
import { approveOverrideCompletion, rejectOverrideCompletion } from "@/lib/services/overrideCompletion";

const DISPUTE_HOURS = 24;

export function requestDeliveryOverride(
  user: AuthUser,
  orderId: string,
  input: { photoId: string; lat?: number; lng?: number; note: string },
) {
  const row = getOrderRow(orderId);
  assertOrderVisible(user, row);
  if (!row) throw new ApiError(404, "Sipariş yok.", "NOT_FOUND");
  assertProviderAction(user, row);
  if (!isOrderStatus(row.status) || row.status !== "ready") {
    throw new ApiError(409, "Talep yalnızca hazır siparişte.", "INVALID_TRANSITION");
  }
  // Spec: kodsuz teslim bir kez; tablo order_id UNIQUE (eskiden ikinci talep 500 veriyordu).
  if (getDeliveryOverrideByOrder(orderId)) {
    throw new ApiError(409, "Kodsuz teslim hakkı kullanıldı.", "OVERRIDE_USED");
  }
  assertDeliveryDayReached(row);
  const photo = photosForOrder(orderId).find((p) => p.id === input.photoId);
  if (!photo) {
    throw new ApiError(400, "Fotoğraf siparişe ait değil.", "VALIDATION_ERROR");
  }
  if (photo.kind !== "delivery") {
    throw new ApiError(400, "Kanıt olarak teslim fotoğrafı gerekli.", "VALIDATION_ERROR");
  }
  const note = input.note.trim();
  if (note.length < 3) throw new ApiError(400, "Gerekçe zorunlu.", "VALIDATION_ERROR");

  const now = new Date().toISOString();
  const end = new Date(Date.now() + DISPUTE_HOURS * 3_600_000).toISOString();
  runOrderTx(() => {
    insertDeliveryOverride({
      orderId,
      providerId: row.provider_id,
      photoId: input.photoId,
      lat: input.lat,
      lng: input.lng,
      note,
      at: now,
    });
    setOrderAdminHold(orderId, true, end, now);
  });
  notifyDeliveryOverrideOpened(row, end);
  return orderId;
}

export function adminResolveOverride(user: AuthUser, orderId: string, approve: boolean, reason: string) {
  assertSuperAdmin(user);
  const row = getOrderRow(orderId);
  if (!row) throw new ApiError(404, "Sipariş yok.", "NOT_FOUND");
  const why = reason.trim();
  if (why.length < 3) throw new ApiError(400, "Admin gerekçesi zorunlu.", "VALIDATION_ERROR");
  if (getOpenDisputeForOrder(orderId)) {
    throw new ApiError(409, "Açık itiraz var; önce itirazı karara bağla.", "DISPUTE_OPEN");
  }
  const now = new Date().toISOString();
  const actor = { id: user.id, role: user.role };
  if (approve) approveOverrideCompletion(orderId, actor, why, now);
  else rejectOverrideCompletion(orderId, actor, why, now);
  return orderId;
}
