import { addonKey, type LaundrySize, type OrderAddonLine } from "@/lib/laundryModel";
import { normalizeAddonLines, requiresPriceApproval } from "@/lib/pickupRules";
import {
  addonsFromItems,
  listOrderItems,
  orderedSizeFromItems,
  replaceAddonItems,
  type OrderItemRow,
} from "@/lib/db/orderItems";
import { ensureProviderPriceGrid, getAddonPrice, getSizePrice } from "@/lib/db/providerPrices";
import { getAppointment } from "@/lib/db/appointments";
import { deleteHandoffCode } from "@/lib/db/handoffCodes";
import { getPaymentByOrderId } from "@/lib/db/payments";
import {
  getOrderRow,
  runOrderTx,
  updateOrderCancelReason,
  updateOrderCapacityCommit,
  updateOrderPickupConfirm,
  updateOrderPriceChange,
  updateOrderStatus,
  updateOrderPickupSummaryApproved,
  recordTransition,
  type OrderRow,
} from "@/lib/db/orders";
import type { AuthUser } from "@/lib/auth/types";
import { ApiError } from "@/lib/errors";
import { assertCustomerConsent, assertOrderVisible, assertProviderAction } from "@/lib/orders/orderAuth";
import { quoteLaundry, type LaundryQuote } from "@/lib/pricing";
import { isOrderStatus } from "@/lib/status";
import type { PackageId } from "@/lib/types";
import { photosForOrder } from "@/lib/services/photoService";
import { assertPickupWindowStarted } from "@/lib/services/pickupTimingService";
import { parseAllocations } from "@/lib/db/providerCapacity";
import {
  releaseOrderCapacity,
  remainingExpressQuotaOnDate,
  reserveOrderCapacity,
  scheduleLine,
} from "@/lib/services/capacityService";
import { authorizePaymentAndHold, voidPayment } from "@/lib/services/paymentService";
import { activatePickupHandoffCode } from "@/lib/services/handoffService";
import { notifyPickupSummaryReady } from "@/lib/services/notificationService";

const PRICE_MISSING = () => new ApiError(400, "Bu boy/ek için fiyat tanımlı değil.", "PRICE_MISSING");

/**
 * Kapı fiyatı: sipariş anındaki satır fiyatları korunur (order_items.unit_price);
 * yalnız yeni boy veya yeni ek için güncel fiyat tablosu kullanılır (D1).
 */
function doorQuote(
  row: OrderRow,
  items: OrderItemRow[],
  confirmedSize: LaundrySize,
  confirmedAddons: OrderAddonLine[],
): { quote: LaundryQuote; addonPrices: Map<string, number> } {
  const packageId = row.package_id as PackageId;
  const sizeItem = items.find((i) => i.kind === "size");
  const sizePrice =
    sizeItem && sizeItem.variant === confirmedSize
      ? sizeItem.unit_price
      : getSizePrice(row.provider_id, packageId, confirmedSize);
  if (sizePrice == null) throw PRICE_MISSING();

  const snapshot = new Map(items.filter((i) => i.kind === "addon").map((i) => [i.variant, i.unit_price]));
  const addonPrices = new Map<string, number>();
  for (const a of confirmedAddons) {
    const key = addonKey(a.addon, a.variant);
    const p = snapshot.get(key) ?? getAddonPrice(row.provider_id, a.addon, a.variant);
    if (p == null) throw PRICE_MISSING();
    addonPrices.set(key, p);
  }
  const quote = quoteLaundry({
    packageId,
    size: confirmedSize,
    addons: confirmedAddons,
    express: Boolean(row.express),
    sizePrice,
    addonUnitPrices: Object.fromEntries(addonPrices),
  });
  return { quote, addonPrices };
}

function allocatedUnits(row: OrderRow) {
  return parseAllocations(row.capacity_allocations).reduce((sum, a) => sum + a.units, 0);
}

/**
 * Birim değiştiyse kapasiteyi yeni birimle yeniden ayırır (aynı transaction içinde çağrılmalı).
 * Rezerv olmazsa CAPACITY / EXPRESS_QUOTA; çağıranın transaction'ı geri alınır.
 */
function reReserveCapacity(row: OrderRow, units: number, addons: OrderAddonLine[], now: string) {
  const allocations = parseAllocations(row.capacity_allocations);
  if (!allocations.length) return;
  if (allocatedUnits(row) === units) return;
  const express = Boolean(row.express);
  releaseOrderCapacity(row.provider_id, allocations, express);
  const pickup = getAppointment(row.id, "pickup");
  const line = scheduleLine({
    packageId: row.package_id as PackageId,
    machineUnits: units,
    addons,
    pickupDate: pickup?.date ?? row.estimated_delivery_date ?? "",
    express,
    pickupWindowStart: pickup?.window_start,
  });
  let reserved: ReturnType<typeof reserveOrderCapacity>;
  try {
    reserved = reserveOrderCapacity(row.provider_id, line);
  } catch (e) {
    if (e instanceof ApiError && e.code.startsWith("CAPACITY")) {
      throw express
        ? new ApiError(409, "Acil kontenjan bu boy için yetmiyor.", "EXPRESS_QUOTA")
        : new ApiError(409, "Bu boy için hizmet verenin kapasitesi yetmiyor.", "CAPACITY");
    }
    throw e;
  }
  updateOrderCapacityCommit({
    id: row.id,
    promisedDeliveryDate: reserved.schedule.deliveryDate,
    allocationsJson: JSON.stringify(reserved.allocations),
    updatedAt: now,
    setOriginal: (row.delay_count ?? 0) === 0,
  });
}

/** Acilde boy artışı kotayı aşıyorsa kapıda hemen reddet (müşteri onayına bile gitmesin). */
function assertExpressQuotaFor(row: OrderRow, units: number) {
  if (!row.express) return;
  const current = allocatedUnits(row);
  if (!current || units <= current) return;
  const pickup = getAppointment(row.id, "pickup");
  if (!pickup) return;
  const left = remainingExpressQuotaOnDate(row.provider_id, pickup.date);
  if (units - current > left) {
    throw new ApiError(409, "Acil kontenjan bu boy için yetmiyor.", "EXPRESS_QUOTA");
  }
}

export function confirmPickupAtDoor(
  user: AuthUser,
  orderId: string,
  input: { confirmedSize: LaundrySize; addons: OrderAddonLine[]; colorGroups: number },
) {
  const row = getOrderRow(orderId);
  assertOrderVisible(user, row);
  if (!row) throw new ApiError(404, "Sipariş yok.", "NOT_FOUND");
  assertProviderAction(user, row);
  if (!isOrderStatus(row.status) || row.status !== "accepted") {
    throw new ApiError(409, "Kapı doğrulaması yalnızca kabul sonrası.", "INVALID_TRANSITION");
  }
  assertPickupWindowStarted(row);
  const photos = photosForOrder(orderId);
  if (!photos.some((p) => p.kind === "dropoff" || !p.kind)) {
    throw new ApiError(400, "Kapıda en az bir fotoğraf gerekli.", "VALIDATION_ERROR");
  }

  const items = listOrderItems(orderId);
  const orderedSize = orderedSizeFromItems(items) ?? row.size;
  if (!orderedSize) throw new ApiError(500, "Sipariş boyu yok.", "INTERNAL");

  const orderedAddons = addonsFromItems(items);
  const confirmedAddons = normalizeAddonLines(input.addons);
  ensureProviderPriceGrid(row.provider_id);

  const { quote, addonPrices } = doorQuote(row, items, input.confirmedSize, confirmedAddons);
  // Müşterinin onayladığı tutar = yetkilendirilmiş ödeme (rezerv); onaysız artış ödemeye yazılmaz.
  const approved = getPaymentByOrderId(orderId)?.amount ?? row.total;
  const needsApproval = requiresPriceApproval(
    orderedSize,
    orderedAddons,
    input.confirmedSize,
    confirmedAddons,
    { approved, next: quote.total },
  );
  assertExpressQuotaFor(row, quote.machineUnits);

  const priceChange = needsApproval ? "pending" : "none";
  const now = new Date().toISOString();

  runOrderTx(() => {
    replaceAddonItems(orderId, confirmedAddons, addonPrices);
    // Özet değişti: müşteri onayı sıfırlanır, eski alım kodu geçersiz (yeniden onayda yeni kod).
    updateOrderPickupConfirm({
      id: orderId,
      confirmedSize: input.confirmedSize,
      colorGroups: input.colorGroups,
      machineUnits: quote.machineUnits,
      total: quote.total,
      commission: quote.commission,
      priceChange,
      at: now,
    });
    deleteHandoffCode(orderId, "pickup");
    if (!needsApproval) {
      // Tutar onaylanandan büyük değil: rezerv yalnız azalabilir (bakiye hatası olamaz).
      authorizePaymentAndHold({
        orderId,
        amount: quote.total,
        commission: quote.commission,
        at: now,
        userId: row.user_id,
      });
      reReserveCapacity(row, quote.machineUnits, confirmedAddons, now);
    }
  });

  // O2: müşteri kapıda uygulamayı açmazsa süreç tıkanmasın.
  notifyPickupSummaryReady(row, needsApproval ? { total: quote.total } : null);
  return orderId;
}

export function respondPriceChange(user: AuthUser, orderId: string, action: "approve" | "reject") {
  const row = getOrderRow(orderId);
  assertOrderVisible(user, row);
  if (!row) throw new ApiError(404, "Sipariş yok.", "NOT_FOUND");
  assertCustomerConsent(user, row);
  if (row.price_change !== "pending") {
    throw new ApiError(409, "Bekleyen fiyat değişikliği yok.", "INVALID_TRANSITION");
  }
  if (row.status !== "accepted") {
    throw new ApiError(409, "Fiyat değişikliği bu aşamada yanıtlanamaz.", "INVALID_TRANSITION");
  }
  const now = new Date().toISOString();
  if (action === "approve") {
    const addons = addonsFromItems(listOrderItems(orderId));
    try {
      runOrderTx(() => {
        reReserveCapacity(row, row.machine_units, addons, now);
        // Rezerv artışı müşteri onayında; bakiye yetmezse hepsi geri alınır, fiyat "pending" kalır.
        authorizePaymentAndHold({
          orderId,
          amount: row.total,
          commission: row.commission,
          at: now,
          userId: row.user_id,
        });
        updateOrderPriceChange(orderId, "approved", now);
        // Tek adım (O4): yeni boy/tutar onayı kapı özetini de onaylar; alım kodu hemen açılır.
        updateOrderPickupSummaryApproved(orderId, now);
        activatePickupHandoffCode(orderId);
      });
    } catch (e) {
      if (e instanceof ApiError && e.code === "INSUFFICIENT_BALANCE") {
        throw new ApiError(
          402,
          "Bakiye yetersiz. Yeni tutar için Hesap'tan bakiye yükle, sonra tekrar onayla.",
          "INSUFFICIENT_BALANCE",
        );
      }
      throw e;
    }
    return orderId;
  }

  runOrderTx(() => {
    updateOrderPriceChange(orderId, "rejected", now);
    updateOrderCancelReason(orderId, "size_rejected", now);
    updateOrderStatus({
      id: orderId,
      status: "cancelled",
      updatedAt: now,
      paymentStatus: "voided",
    });
    recordTransition({
      orderId,
      fromStatus: row.status,
      toStatus: "cancelled",
      actorId: user.id,
      actorRole: user.role,
      note: "size_rejected",
      at: now,
    });
    releaseOrderCapacity(
      row.provider_id,
      parseAllocations(row.capacity_allocations),
      Boolean(row.express),
    );
    if (getPaymentByOrderId(orderId)) voidPayment(orderId, now);
  });

  return orderId;
}
