import { capitalizeNameTr } from "@/lib/validation/personName";
import { randomUUID } from "node:crypto";
import { assertNotBlocked } from "@/lib/services/blockService";
import { generatePublicCode } from "@/lib/handoff/codegen";
import {
  checkHandoffPin,
  issueReturnHandoffCode,
  customerHandoffSecrets,
} from "@/lib/services/handoffService";
import { markHandoffUsed } from "@/lib/db/handoffCodes";
import { expireOne, shouldExpire } from "@/lib/services/expireOrdersService";
import { disputeStateForOrder } from "@/lib/services/disputeService";
import { getDeliveryOverrideByOrder } from "@/lib/db/deliveryOverride";
import {
  assertCanServeOrder,
  planOrder,
  remainingExpressQuotaOnDate,
  releaseOrderCapacity,
  reserveOrderCapacity,
  scheduleLine,
} from "@/lib/services/capacityService";
import { parseAllocations } from "@/lib/db/providerCapacity";
import { addonKey, machineUnitsFor, type LaundrySize, type OrderAddonLine } from "@/lib/laundryModel";
import { assertReadyForDroppedOff, normalizeAddonLines } from "@/lib/pickupRules";
import {
  addonsFromItems,
  insertOrderItem,
  listOrderItems,
} from "@/lib/db/orderItems";
import { ensureProviderPriceGrid, getAddonPrice } from "@/lib/db/providerPrices";
import { quoteForProviderOrder } from "@/lib/pricingServer";
import { getAppointment, insertAppointment, listAppointmentsForOrder } from "@/lib/db/appointments";
import { listSlots } from "@/lib/db/providers";
import { computeRespondBy } from "@/lib/scheduling/respondBy";
import { pickupInstantIso, windowLabel } from "@/lib/scheduling/windows";
import { EXPRESS_TODAY_LEAD_MS, capRespondBy } from "@/lib/scheduling/leadTimes";
import { isoDateInIstanbul } from "@/lib/capacity/istanbul";
import { getUserById } from "@/lib/db/auth";
import { isStaffRole, isSuperAdminUser } from "@/lib/auth/staff";
import { assertNotSelfOrder } from "@/lib/orders/selfOrder";
import {
  assertCustomerAction,
  assertOrderVisible,
  assertProviderAction,
  isAdminActor,
} from "@/lib/orders/orderAuth";
import {
  assertCalendarWindow,
  buildDeliveryWindows,
  computeDeliveryDay,
  DELIVERY_HORIZON_DAYS,
} from "@/lib/services/calendarService";
import { laundryDeliveryStrategy } from "@/lib/fulfillment";
import {
  canAddPhotos,
  canCancel,
  canProviderReject,
  canTransition,
  isDelayFreeCancel,
  isOrderStatus,
  nextOperationalStatus,
  type OrderStatusId,
} from "@/lib/status";
import type {
  AppointmentWindow,
  CreateOrderInput,
  DropMethod,
  Order,
  OrderPhotoKind,
  OrderStatusEvent,
  PackageId,
  PaymentStatus,
} from "@/lib/types";
import type { AuthUser } from "@/lib/auth/types";
import { getProfile } from "@/lib/db/providers";
import {
  getOrderRow,
  insertOrderRow,
  updateOrderCancelReason,
  listHistoryRows,
  listOrderRowsAll,
  listOrderRowsForProvider,
  recordTransition,
  runOrderTx,
  updateOrderCapacityCommit,
  updateOrderStatus,
  type OrderRow,
} from "@/lib/db/orders";
import { getProvider } from "@/lib/services/catalogService";
import { addPhoto, photosForOrder } from "@/lib/services/photoService";
import { reviewForOrder } from "@/lib/services/reviewService";
import { assertProviderOrderable } from "@/lib/services/providerService";
import { logger } from "@/lib/logger";
import { ApiError } from "@/lib/errors";
import {
  notifyNewOrder,
  notifyStatusChange,
} from "@/lib/services/notificationService";
import {
  authorizePayment,
  capturePayment,
  paymentForOrder,
  paymentsForOrders,
  voidPayment,
} from "@/lib/services/paymentService";
import { holdForOrder } from "@/lib/services/walletService";

export type OrderAction = "accept" | "reject" | "advance" | "deliver" | "cancel";

function deliveryMode(): "door" {
  return "door";
}

function isCustomerViewer(viewer: AuthUser | undefined, row: OrderRow) {
  if (!viewer) return false;
  if (isAdminActor(viewer)) return false;
  return row.user_id === viewer.id;
}

function assertDeliveryPhoto(orderId: string) {
  const photos = photosForOrder(orderId);
  if (!photos.some((p) => p.kind === "delivery")) {
    throw new ApiError(400, "Teslim için en az bir teslim fotoğrafı gerekli.", "VALIDATION_ERROR");
  }
}

/** Veren görünümü: kabulden sonra müşterinin adı ve mahallesi. Kapı noktası yalnız alım ve teslimde. */
function customerForProvider(row: OrderRow, viewer: AuthUser | undefined, lean: boolean) {
  if (lean || !viewer || viewer.id !== row.provider_id || !row.user_id) return {};
  if (row.status === "pending" || row.status === "rejected") return {};
  const u = getUserById(row.user_id);
  if (!u) return {};
  const pickupByProvider = row.status === "accepted" && row.handoff !== "customer_drops";
  const door = (pickupByProvider || row.status === "ready") && u.home_lat != null && u.home_lng != null;
  return {
    customerName: capitalizeNameTr(u.full_name || u.name || "") || null,
    customerNeighborhood: u.home_neighborhood?.trim() || null,
    // Adres yalnız iş sürerken: kapanmış siparişte veren adresi görmez.
    doorAddress: ADDRESS_VISIBLE.has(row.status) ? row.door_address?.trim() || null : null,
    customerLat: door ? u.home_lat : null,
    customerLng: door ? u.home_lng : null,
  };
}

const ADDRESS_VISIBLE = new Set(["accepted", "dropped_off", "washing", "ironing", "ready", "admin_pending"]);

function providerDoorForCustomer(row: OrderRow, viewer: AuthUser | undefined) {
  if (!viewer || !row.user_id || viewer.id !== row.user_id) return {};
  if (row.status !== "accepted" || row.handoff !== "customer_drops") return {};
  const profile = getProfile(row.provider_id);
  if (profile?.lat == null || profile.lng == null) return { providerLat: null, providerLng: null };
  return { providerLat: profile.lat, providerLng: profile.lng };
}
function orderHandoff(row: OrderRow): "provider_picks" | "customer_drops" {
  return row.handoff === "customer_drops" ? "customer_drops" : "provider_picks";
}

/** Yol tarifi hedefi: alımda giden kişi, teslimde yıkayan. Hedefi istemci seçmez. */
export function doorTargetForViewer(user: AuthUser, orderId: string): { lat: number; lng: number } {
  const row = getOrderRow(orderId);
  assertOrderVisible(user, row);
  if (!row) throw new ApiError(404, "Sipariş yok.", "NOT_FOUND");
  const handoff = orderHandoff(row);
  const isProvider = user.id === row.provider_id;
  const isCustomer = Boolean(row.user_id) && user.id === row.user_id;

  if (row.status === "accepted" && handoff === "customer_drops") {
    if (!isCustomer) throw new ApiError(403, "Bu alımda yol tarifi çamaşırı bırakan müşteriye ait.", "FORBIDDEN");
    const profile = getProfile(row.provider_id);
    if (profile?.lat == null || profile.lng == null) {
      throw new ApiError(409, "Hizmet verenin kapı konumu yok.", "VALIDATION_ERROR");
    }
    return { lat: profile.lat, lng: profile.lng };
  }

  if (row.status === "accepted" && handoff === "provider_picks") {
    if (!isProvider) throw new ApiError(403, "Bu alımda yol tarifi hizmet verene ait.", "FORBIDDEN");
  } else if (row.status === "ready") {
    if (!isProvider) throw new ApiError(403, "Teslim yol tarifi hizmet verene ait.", "FORBIDDEN");
  } else {
    throw new ApiError(409, "Yol tarifi alım veya teslim sırasında açılır.", "INVALID_TRANSITION");
  }

  const customer = row.user_id ? getUserById(row.user_id) : undefined;
  if (customer?.home_lat == null || customer.home_lng == null) {
    throw new ApiError(409, "Müşterinin kapı konumu yok.", "VALIDATION_ERROR");
  }
  return { lat: customer.home_lat, lng: customer.home_lng };
}

function toOrder(
  row: OrderRow,
  viewer?: AuthUser,
  lean = false,
  payCache?: Map<string, ReturnType<typeof paymentForOrder>>,
): Order {
  const drop = row.drop_method as DropMethod;
  const status = row.status as OrderStatusId;
  const pay = payCache?.get(row.id) ?? paymentForOrder(row.id);
  const payStatus = (pay?.status ?? row.payment_status) as PaymentStatus;
  const items = lean ? [] : listOrderItems(row.id);
  const addons = addonsFromItems(items);
  const size = (row.size ?? items.find((i) => i.kind === "size")?.variant) as LaundrySize;
  const cancelCtx = { pickupConfirmedAt: row.pickup_confirmed_at, delayCount: row.delay_count };
  const appts = lean ? [] : listAppointmentsForOrder(row.id);
  const pickupAppt = appts.find((x) => x.kind === "pickup");
  const pickup = pickupAppt
    ? { date: pickupAppt.date, windowStart: pickupAppt.window_start, windowEnd: pickupAppt.window_end }
    : null;
  return {
    id: row.id,
    providerId: row.provider_id,
    packageId: row.package_id as Order["packageId"],
    size: size ?? "orta",
    confirmedSize: row.confirmed_size,
    addons,
    machineUnits: row.machine_units,
    express: Boolean(row.express),
    drop,
    handoff: row.handoff === "customer_drops" ? "customer_drops" : "provider_picks",
    slot: row.slot,
    pickup,
    delivery: (() => {
      const a = appts.find((x) => x.kind === "delivery");
      return a ? { date: a.date, windowStart: a.window_start, windowEnd: a.window_end } : null;
    })(),
    respondBy: row.respond_by ?? null,
    note: row.note,
    fulfillmentType: "dropoff",
    total: row.total,
    commission: row.commission,
    status,
    createdAt: row.created_at,
    photos: lean ? [] : photosForOrder(row.id),
    review: lean ? null : reviewForOrder(row.id),
    publicCode: row.public_code ?? null,
    pickupHandoffCode: isCustomerViewer(viewer, row) ? customerHandoffSecrets(row).pickupHandoffCode : null,
    returnHandoffCode: isCustomerViewer(viewer, row) ? customerHandoffSecrets(row).returnHandoffCode : null,
    pickupSummaryApprovedAt: row.pickup_summary_approved_at ?? null,
    adminHold: Boolean(row.admin_hold),
    disputeWindowEnd: row.dispute_window_end ?? null,
    paymentStatus: payStatus,
    paidAt: payStatus === "captured" ? (pay?.updatedAt ?? row.paid_at) : row.paid_at,
    payment: pay,
    customerId: row.user_id,
    ...(isCustomerViewer(viewer, row) ? { doorAddress: row.door_address ?? null } : {}),
    ...customerForProvider(row, viewer, lean),
    ...providerDoorForCustomer(row, viewer),
    deliveryMode: (row.delivery_mode as "door" | "point" | null) ?? deliveryMode(),
    priceChange: row.price_change ?? "none",
    colorGroups: row.color_groups,
    pickupConfirmedAt: row.pickup_confirmed_at,
    cancelReason: row.cancel_reason,
    estimatedDeliveryDate: row.estimated_delivery_date ?? null,
    promisedDeliveryDate: row.promised_delivery_date ?? null,
    originalPromisedDate: row.original_promised_date ?? row.promised_delivery_date ?? null,
    delayCount: row.delay_count ?? 0,
    delayReason: row.delay_reason ?? null,
    expressRefund: row.express_refund ?? 0,
    cancelNote: row.cancel_note ?? null,
    canCustomerCancel: canCancel(status, cancelCtx),
    delayFreeCancel: isDelayFreeCancel(status, cancelCtx),
    canProviderReject: canProviderReject(status, cancelCtx),
    dispute: lean ? null : disputeStateForOrder(row),
    ...overrideView(lean ? undefined : getDeliveryOverrideByOrder(row.id)),
    updatedAt: row.updated_at,
  };
}

/** Kodsuz teslim talebi: durum + verenin gerekçesi (müşteri kartında itiraz kararı için görünür; Y-N6). */
function overrideView(ov: { status: "pending" | "approved" | "rejected"; note: string } | undefined) {
  return {
    deliveryOverrideStatus: ov?.status ?? null,
    deliveryOverrideNote: ov?.note?.trim() || null,
  };
}

export function getOrder(id: string, viewer?: AuthUser): Order | undefined {
  const row = getOrderRow(id);
  return row ? toOrder(row, viewer) : undefined;
}

export function getOrderFor(user: AuthUser, id: string): Order {
  const row = getOrderRow(id);
  assertOrderVisible(user, row);
  return toOrder(row!, user);
}

export function listOrdersFor(user: AuthUser, limit = 100, offset = 0): Order[] {
  const rows = isSuperAdminUser(user)
    ? listOrderRowsAll(limit, offset)
    : listOrderRowsForProvider(user.id, limit, offset);
  const payCache = paymentsForOrders(rows.map((r) => r.id));
  return rows.flatMap((row) => {
    try {
      // Müşterinin kendi siparişi tam gelir: itiraz, foto, yorum ve randevular takip ekranında
      // gerekli (K1–K3). Veren kartı ayrıntıyı kendisi çeker; liste onun için hafif kalır.
      return [toOrder(row, user, row.user_id !== user.id, payCache)];
    } catch (e) {
      logger.error({ err: e, orderId: row.id }, "Sipariş satırı okunamadı.");
      return [];
    }
  });
}

function assertNotAdminOrder(userId: string) {
  const row = getUserById(userId);
  if (row && (isStaffRole(row.role) || row.super_admin)) {
    throw new ApiError(403, "Yönetim hesabı sipariş veremez.", "ADMIN_CANNOT_ORDER");
  }
}

export function createOrder(input: CreateOrderInput, userId: string): Order {
  assertNotAdminOrder(userId);
  const provider = getProvider(input.providerId);
  if (!provider) throw new ApiError(404, "Hizmet veren bulunamadı.", "NOT_FOUND");
  assertNotSelfOrder(userId, provider.id);
  assertNotBlocked(userId, provider.id);
  const profile = getProfile(input.providerId);
  if (profile?.suspended) {
    throw new ApiError(409, "Bu hizmet veren askıda; yeni sipariş alınamaz.", "PROVIDER_SUSPENDED");
  }
  assertProviderOrderable(provider.id);
  assertFulfillmentReady();
  return createLaundryOrder(input, userId, provider);
}

function validateDrop(provider: NonNullable<ReturnType<typeof getProvider>>, input: CreateOrderInput) {
  if (input.drop !== "kapi" || !provider.drops.includes("kapi")) {
    throw new ApiError(400, "Bu teslimat yöntemi kapalı.", "VALIDATION_ERROR");
  }
}

/**
 * Alım penceresi takvimde seçilebilir olmalı; teslim gününü sistem hesaplar (BR-017).
 * Teslim pencereleri kapasiteden bağımsızdır; acilde bitiş ≤ alım başlangıcı + 24 sa.
 * Dönen değer: sistemin hesapladığı teslim günü.
 */
function validateWindows(
  providerId: string,
  input: CreateOrderInput,
  addons: OrderAddonLine[],
  express = false,
): string {
  const now = new Date();
  try {
    assertCalendarWindow(providerId, input.pickup, now, express);
  } catch {
    throw new ApiError(400, "Seçilen pencere müsait değil.", "VALIDATION_ERROR");
  }
  if (input.delivery.date < input.pickup.date) {
    throw new ApiError(400, "Teslim alımdan önce teslim olamaz.", "VALIDATION_ERROR");
  }
  const day = computeDeliveryDay(
    providerId,
    {
      pickupDate: input.pickup.date,
      windowStart: input.pickup.windowStart,
      windowEnd: input.pickup.windowEnd,
      packageId: input.packageId ?? "tam",
      size: input.size,
      addons,
      express,
    },
    now,
  );
  if (!day.ok) {
    throw new ApiError(400, day.reason, express ? "EXPRESS_NO_DELIVERY_WINDOW" : "NO_DELIVERY_WINDOW");
  }
  const same = (w: { date: string; start: string; end: string }) =>
    w.date === input.delivery.date &&
    w.start === input.delivery.windowStart &&
    w.end === input.delivery.windowEnd;
  if (express) {
    if (!day.windows.some(same)) {
      throw new ApiError(
        400,
        "Acil teslim penceresi alımdan sonraki 24 saat içinde bitmeli.",
        "EXPRESS_NO_DELIVERY_WINDOW",
      );
    }
    return day.deliveryDate;
  }
  if (input.delivery.date < day.deliveryDate) {
    throw new ApiError(400, "Teslim penceresi işlem süresinden önce olamaz.", "VALIDATION_ERROR");
  }
  const open = buildDeliveryWindows(providerId, day.deliveryDate, DELIVERY_HORIZON_DAYS, now)
    .flatMap((d) => d.windows)
    .some(same);
  if (!open) {
    throw new ApiError(400, "Seçilen teslim penceresi müsait değil.", "VALIDATION_ERROR");
  }
  return day.deliveryDate;
}

function insertPendingOrder(args: {
  providerId: string;
  packageId: string;
  size: LaundrySize;
  addons: OrderAddonLine[];
  express: boolean;
  drop: DropMethod;
  handoff: "provider_picks" | "customer_drops";
  slot: string;
  pickup: AppointmentWindow;
  delivery: AppointmentWindow;
  note: string;
  address: string | null;
  quote: { total: number; commission: number; machineUnits: number; sizePrice: number };
  userId: string;
  estimatedDeliveryDate: string | null;
  respondBy: string;
}) {
  const now = new Date().toISOString();
  const id = `k-${randomUUID().slice(0, 8)}`;
  runOrderTx(() => {
    insertOrderRow({
      id,
      provider_id: args.providerId,
      package_id: args.packageId,
      express: args.express ? 1 : 0,
      drop_method: args.drop,
      slot: args.slot,
      note: args.note,
      total: args.quote.total,
      commission: args.quote.commission,
      status: "pending",
      created_at: now,
      updated_at: now,
      user_id: args.userId,
      delivery_mode: deliveryMode(),
      scheduled_window_start: `${args.pickup.date}T${args.pickup.windowStart}:00+03:00`,
      size: args.size,
      machine_units: args.quote.machineUnits,
      estimated_delivery_date: args.estimatedDeliveryDate,
      respond_by: args.respondBy,
      public_code: generatePublicCode(),
      door_address: args.address,
      handoff: args.handoff,
    });
    insertOrderItem({
      order_id: id,
      kind: "size",
      variant: args.size,
      qty: 1,
      unit_price: args.quote.sizePrice,
    });
    for (const a of args.addons) {
      const key = addonKey(a.addon, a.variant);
      const unit = getAddonPrice(args.providerId, a.addon, a.variant);
      if (unit == null) throw new ApiError(400, "Ek fiyatı tanımlı değil.", "VALIDATION_ERROR");
      insertOrderItem({
        order_id: id,
        kind: "addon",
        variant: key,
        qty: a.qty,
        unit_price: unit,
      });
    }
    recordTransition({
      orderId: id,
      fromStatus: null,
      toStatus: "pending",
      actorId: args.userId,
      actorRole: "customer",
      note: null,
      at: now,
    });
    authorizePayment({
      orderId: id,
      amount: args.quote.total,
      commission: args.quote.commission,
      at: now,
    });
    insertAppointment({
      orderId: id,
      kind: "pickup",
      date: args.pickup.date,
      windowStart: args.pickup.windowStart,
      windowEnd: args.pickup.windowEnd,
      at: now,
    });
    insertAppointment({
      orderId: id,
      kind: "delivery",
      date: args.delivery.date,
      windowStart: args.delivery.windowStart,
      windowEnd: args.delivery.windowEnd,
      at: now,
    });
    // ledger.order_id → orders: rezerv sipariş satırından sonra (FK).
    holdForOrder(args.userId, id, args.quote.total);
  });
  return id;
}

function createLaundryOrder(input: CreateOrderInput, userId: string, provider: NonNullable<ReturnType<typeof getProvider>>): Order {
  if (!input.packageId) {
    throw new ApiError(400, "Paket seç.", "VALIDATION_ERROR");
  }

  const pack = provider.packages.find((p) => p.id === input.packageId);
  if (!pack) throw new ApiError(400, "Bu paket bu komşuda yok.", "VALIDATION_ERROR");

  validateDrop(provider, input);
  ensureProviderPriceGrid(provider.id);
  const addons = normalizeAddonLines(input.addons);
  const express = Boolean(input.express);
  const now = new Date();
  const units = machineUnitsFor(input.size, addons);
  if (express) {
    if (!provider.express) {
      throw new ApiError(400, "Bu hizmet veren acil teslim sunmuyor.", "EXPRESS_NOT_OFFERED");
    }
    if (input.pickup.date !== isoDateInIstanbul(now)) {
      throw new ApiError(400, "Acil teslim yalnız bugün alım için seçilebilir.", "EXPRESS_NOT_TODAY");
    }
    const start = pickupInstantIso(input.pickup.date, input.pickup.windowStart);
    if (start.getTime() < now.getTime() + EXPRESS_TODAY_LEAD_MS) {
      throw new ApiError(
        400,
        "Acil alım için pencere başlangıcına en az 75 dakika kalmalı.",
        "EXPRESS_LEAD_TIME",
      );
    }
    const quotaLeft = remainingExpressQuotaOnDate(provider.id, input.pickup.date);
    if (quotaLeft <= 0) {
      throw new ApiError(409, "Bu komşuda acil kontenjan yok.", "EXPRESS_QUOTA");
    }
    if (units > quotaLeft) {
      throw new ApiError(409, "Bugünün acil kontenjanı bu sipariş için yetmiyor.", "EXPRESS_QUOTA");
    }
  }
  const line = scheduleLine({
    packageId: input.packageId,
    machineUnits: 0,
    addons,
    pickupDate: input.pickup.date,
    express,
    pickupWindowStart: input.pickup.windowStart,
  });
  const quotePreview = quoteForProviderOrder(
    provider.id,
    input.packageId,
    input.size,
    addons,
    express,
  );
  line.machineUnits = quotePreview.machineUnits;
  const plan = planOrder(provider.id, line);
  if (!plan) {
    throw new ApiError(409, "Bu tarihlerde kapasite uygun değil.", "CAPACITY");
  }
  const deliveryDate = validateWindows(provider.id, input, addons, express);
  const quote = quotePreview;
  assertCanServeOrder(provider.id, quote.machineUnits);
  const slot = windowLabel(input.pickup.date, input.pickup.windowStart, input.pickup.windowEnd);
  const createdAt = now;
  // Cevap süresi alım cutoff'unu geçemez; yoksa talep, veren cevap vermeden düşer (Y2).
  const respondBy = capRespondBy(
    computeRespondBy(createdAt, listSlots(provider.id, true), express),
    pickupInstantIso(input.pickup.date, input.pickup.windowStart),
  );

  const id = insertPendingOrder({
    providerId: provider.id,
    packageId: input.packageId,
    size: input.size,
    addons,
    express,
    drop: "kapi",
    handoff: input.handoff === "customer_drops" ? "customer_drops" : "provider_picks",
    slot,
    pickup: input.pickup,
    delivery: input.delivery,
    note: (input.note ?? "").trim().slice(0, 500),
    address: input.address?.trim().slice(0, 200) || null,
    quote,
    userId,
    estimatedDeliveryDate: deliveryDate,
    respondBy,
  });
  const order = getOrder(id)!;
  notifyNewOrder({
    id,
    provider_id: provider.id,
    user_id: userId,
    machineUnits: quote.machineUnits,
  });
  return order;
}

function orderStatus(row: OrderRow): OrderStatusId {
  if (!isOrderStatus(row.status)) {
    throw new ApiError(500, "Geçersiz sipariş durumu.", "INTERNAL");
  }
  return row.status;
}

function assertFulfillmentReady() {
  if (!laundryDeliveryStrategy.ready) {
    throw new ApiError(409, "Bu hizmet tipi henüz açık değil.", "CATEGORY_NOT_READY");
  }
  return laundryDeliveryStrategy;
}

function transitionRole(user: AuthUser, row: OrderRow, to: OrderStatusId): AuthUser["role"] {
  if (isSuperAdminUser(user)) return "admin";
  if (to === "cancelled" || to === "disputed") {
    return row.user_id === user.id ? "customer" : user.role;
  }
  if (row.provider_id === user.id) return "provider";
  if (row.user_id === user.id) return "customer";
  return user.role;
}

function assertCanMove(row: OrderRow, from: OrderStatusId, to: OrderStatusId, user: AuthUser, packageId: PackageId) {
  assertFulfillmentReady();
  if (canTransition(from, to, transitionRole(user, row, to), { packageId })) {
    return;
  }
  if (to === "ironing" && packageId !== "tam") {
    throw new ApiError(409, "Ütü bu pakette yok.", "INVALID_TRANSITION");
  }
  if (from === "washing" && to === "ready" && packageId === "tam") {
    throw new ApiError(409, "Önce ütü adımı var.", "INVALID_TRANSITION");
  }
  throw new ApiError(409, "Bu duruma geçilemez.", "INVALID_TRANSITION");
}

function assertActionForStatus(user: AuthUser, row: OrderRow, next: OrderStatusId) {
  if (next === "cancelled" || next === "disputed") {
    assertCustomerAction(user, row);
    return;
  }
  assertProviderAction(user, row);
}

type ApplyStatusOpts = {
  /** Aynı transaction'da durumdan önce çalışır (ör. kabulde kapasite rezervi). */
  inTx?: (now: string) => void;
  cancelReason?: string;
  cancelNote?: string | null;
};

export function applyStatus(
  id: string,
  user: AuthUser,
  next: OrderStatusId,
  code?: string,
  note?: string,
  opts?: ApplyStatusOpts,
): Order {
  const row = getOrderRow(id);
  // Taraf olmayana önce 404: 403 ile siparişin varlığı sızmasın.
  assertOrderVisible(user, row);
  if (!row) throw new ApiError(404, "Sipariş yok.", "NOT_FOUND");
  assertActionForStatus(user, row, next);
  const from = orderStatus(row);
  const pack = row.package_id as PackageId;
  assertCanMove(row, from, next, user, pack);
  if (next === "dropped_off") {
    assertReadyForDroppedOff(row);
  }

  const now = new Date().toISOString();
  // Kod kontrolü transaction dışında: yanlış kodda deneme sayacı geri alınmasın.
  const handoffKind = next === "dropped_off" ? "pickup" : next === "completed" ? "return" : null;
  if (next === "completed") assertDeliveryPhoto(id);
  if (handoffKind) checkHandoffPin(row, handoffKind, code);

  const capture = next === "completed";
  const voidPay = next === "rejected" || next === "cancelled";

  runOrderTx(() => {
    opts?.inTx?.(now);
    // Doğru kod: "kullanıldı" işareti durum + tahsil ile aynı transaction'da (tahsil düşerse kod yanmaz).
    if (handoffKind) markHandoffUsed(id, handoffKind, user.id, now);
    if (next === "ready") {
      issueReturnHandoffCode(id);
      updateOrderStatus({ id, status: next, updatedAt: now });
    } else if (capture) {
      updateOrderStatus({
        id,
        status: next,
        updatedAt: now,
        resetAttempts: true,
        paymentStatus: "captured",
        paidAt: now,
      });
    } else if (voidPay) {
      updateOrderStatus({
        id,
        status: next,
        updatedAt: now,
        paymentStatus: "voided",
      });
      if (opts?.cancelReason) updateOrderCancelReason(id, opts.cancelReason, now, opts.cancelNote ?? null);
    } else {
      updateOrderStatus({ id, status: next, updatedAt: now });
    }
    recordTransition({
      orderId: id,
      fromStatus: from,
      toStatus: next,
      actorId: user.id,
      actorRole: user.role,
      note: note?.trim().slice(0, 200) || null,
      at: now,
    });
    if (voidPay) {
      releaseOrderCapacity(
        row.provider_id,
        parseAllocations(row.capacity_allocations),
        Boolean(row.express),
      );
    }
    if (capture) capturePayment(id, now);
    if (voidPay) voidPayment(id, now);
  });

  notifyStatusChange({
    row,
    from,
    next,
    actorId: user.id,
  });
  return toOrder(getOrderRow(id)!, user);
}

export function applyOrderAction(
  id: string,
  action: OrderAction,
  user: AuthUser,
  code?: string,
  reason?: string,
): Order {
  const row = getOrderRow(id);
  assertOrderVisible(user, row);
  if (!row) throw new ApiError(404, "Sipariş yok.", "NOT_FOUND");
  if (action === "cancel") assertCustomerAction(user, row);
  else assertProviderAction(user, row);

  const status = orderStatus(row);
  const cancelCtx = { pickupConfirmedAt: row.pickup_confirmed_at, delayCount: row.delay_count };
  const why = reason?.trim() ?? "";

  if (action === "accept") {
    if (status !== "pending") {
      throw new ApiError(409, "Bu sipariş kabul edilemez.", "INVALID_TRANSITION");
    }
    // PATCH'te lazy expiry: süresi dolmuş talep kabul edilemez (O1).
    const expired = shouldExpire(row, Date.now());
    if (expired) {
      expireOne(row.id, new Date().toISOString(), expired);
      throw new ApiError(409, "Talep süresi doldu.", "EXPIRED");
    }
    const addons = addonsFromItems(listOrderItems(id));
    const pickupAppt = getAppointment(row.id, "pickup");
    const line = scheduleLine({
      packageId: row.package_id as PackageId,
      machineUnits: row.machine_units,
      addons,
      pickupDate: pickupAppt?.date ?? row.estimated_delivery_date ?? "",
      express: Boolean(row.express),
      pickupWindowStart: pickupAppt?.window_start,
    });
    // Rezerv + söz verilen tarih + durum tek transaction'da (D6): geçiş düşerse kapasite sızmaz.
    return applyStatus(id, user, "accepted", undefined, undefined, {
      inTx: (now) => {
        const { schedule, allocations } = reserveOrderCapacity(row.provider_id, line);
        // Söz verilen gün: plan günü, müşteri daha geç teslim penceresi seçtiyse o gün.
        const deliveryAppt = getAppointment(row.id, "delivery");
        const promised =
          deliveryAppt?.date && deliveryAppt.date > schedule.deliveryDate
            ? deliveryAppt.date
            : schedule.deliveryDate;
        updateOrderCapacityCommit({
          id,
          promisedDeliveryDate: promised,
          allocationsJson: JSON.stringify(allocations),
          updatedAt: now,
          setOriginal: true,
        });
      },
    });
  }
  if (action === "reject") {
    if (!canProviderReject(status, cancelCtx)) {
      throw new ApiError(409, "Bu aşamada red yok.", "INVALID_TRANSITION");
    }
    if (status === "accepted" && why.length < 3) {
      throw new ApiError(400, "Kabul edilmiş siparişi reddetmek için gerekçe yaz.", "VALIDATION_ERROR");
    }
    return applyStatus(id, user, "rejected", undefined, why || undefined, {
      cancelReason: status === "accepted" ? "provider_rejected" : "provider_declined",
      cancelNote: why || null,
    });
  }
  if (action === "cancel") {
    if (!canCancel(status, cancelCtx)) {
      throw new ApiError(409, "Bu aşamada iptal yok.", "INVALID_TRANSITION");
    }
    const delayed = isDelayFreeCancel(status, cancelCtx);
    return applyStatus(id, user, "cancelled", undefined, why || undefined, {
      cancelReason: delayed ? "delay_free_cancel" : "customer_cancelled",
      cancelNote: why || null,
    });
  }
  if (action === "deliver") {
    if (status !== "ready" || row.admin_hold) {
      throw new ApiError(409, "Kod ancak hazır siparişte geçer.", "INVALID_TRANSITION");
    }
    return applyStatus(id, user, "completed", code);
  }
  if (action === "advance") {
    const step = nextOperationalStatus(status, row.package_id as PackageId);
    if (!step) throw new ApiError(409, "Daha ileri durum yok.", "INVALID_TRANSITION");
    if (step === "dropped_off" && !code) {
      throw new ApiError(400, "Alım kodu gerekli.", "VALIDATION_ERROR");
    }
    return applyStatus(id, user, step, code);
  }
  throw new ApiError(400, "Bu sipariş için bu aksiyon yok.", "VALIDATION_ERROR");
}

const PHOTO_KINDS: OrderPhotoKind[] = ["dropoff", "pickup", "damage", "delivery", "work"];

/**
 * Tür gönderilmezse varsayılan duruma bağlıdır: yalnız kapıdaki alım aşamasında (`accepted`)
 * kapı fotoğrafı sayılır; sonrasında çekilen kare iş fotoğrafıdır ve kapı kanıtı yerine geçmez.
 */
function parsePhotoKind(raw: string | undefined, status: OrderStatusId): OrderPhotoKind {
  if (!raw) return status === "accepted" ? "dropoff" : "work";
  if (PHOTO_KINDS.includes(raw as OrderPhotoKind)) return raw as OrderPhotoKind;
  throw new ApiError(400, "Fotoğraf türü geçersiz.", "VALIDATION_ERROR");
}

export function listOrderHistory(user: AuthUser, id: string): OrderStatusEvent[] {
  getOrderFor(user, id);
  return listHistoryRows(id).map((row) => ({
    id: row.id,
    from: row.from_status,
    to: row.to_status,
    actorId: row.actor_id,
    actorRole: row.actor_role,
    note: row.note,
    createdAt: row.created_at,
  }));
}

export function listOrderPhotosFor(user: AuthUser, id: string) {
  getOrderFor(user, id);
  return photosForOrder(id);
}

export function addOrderPhoto(user: AuthUser, id: string, buf: Buffer, kindRaw?: string) {
  const row = getOrderRow(id);
  assertOrderVisible(user, row);
  if (!row) throw new ApiError(404, "Sipariş yok.", "NOT_FOUND");
  assertProviderAction(user, row);
  if (!canAddPhotos(orderStatus(row))) {
    throw new ApiError(409, "Bu aşamada fotoğraf eklenmez.", "INVALID_TRANSITION");
  }
  const kind = parsePhotoKind(kindRaw, orderStatus(row));
  return addPhoto(id, buf, kind);
}
