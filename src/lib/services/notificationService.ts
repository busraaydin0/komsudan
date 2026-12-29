import { logger } from "@/lib/logger";
import type { AppNotification } from "@/lib/types";
import type { OrderStatusId } from "@/lib/status";
import { ApiError } from "@/lib/errors";
import type { AuthUser } from "@/lib/auth/types";
import { formatDeliveryDayTr } from "@/lib/capacity/istanbul";
import { customerHasOpenOrder, getOrderRow, type OrderRow } from "@/lib/db/orders";
import { getAppointment } from "@/lib/db/appointments";
import { pickNudgeCopy, pickOrderNotice } from "@/lib/noticeCopy";
import { pendingCustomerHint } from "@/lib/status";
import { allowsNotification } from "@/lib/services/notificationPrefsService";
import {
  countUnread,
  findUnreadOrderNotification,
  getNotification,
  insertNotification,
  latestNotificationOfType,
  listNotificationsForUser,
  markAllNotificationsRead,
  markNotificationRead,
  refreshNotification,
  type NotificationRow,
} from "@/lib/db/notifications";
import { sendPushToUser } from "@/lib/services/pushService";

function toPublic(row: NotificationRow): AppNotification {
  return {
    id: row.id,
    orderId: row.order_id,
    type: row.type,
    title: row.title,
    body: row.body,
    channel: row.channel,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

function pushTo(userId: string | null | undefined, input: {
  orderId?: string | null;
  type: string;
  title: string;
  body: string;
}) {
  if (!userId) return;
  try {
    if (!allowsNotification(userId, input.type)) return;
    const row = insertNotification({ userId, ...input });
    void sendPushToUser(userId, {
      title: row.title,
      body: row.body,
      tag: row.id,
      url: row.order_id ? `/?siparis=${encodeURIComponent(row.order_id)}` : "/",
    });
  } catch (e) {
    logger.error({ err: e }, "Bildirim yazılamadı.");
  }
}

/** "Cmt 21 Ara 10:00–12:00" — alım penceresi yoksa null. */
function pickupWindowText(orderId: string): string | null {
  try {
    const appt = getAppointment(orderId, "pickup");
    if (!appt) return null;
    return `${formatDeliveryDayTr(appt.date)} ${appt.window_start}–${appt.window_end}`;
  } catch {
    return null;
  }
}

function orderRef(row: OrderRow): string {
  return row.public_code?.trim() || "Siparişin";
}

export function notifyNewOrder(row: {
  id: string;
  provider_id: string;
  user_id: string | null;
  machineUnits: number;
}) {
  if (row.provider_id === row.user_id) return;
  const order = getOrderRow(row.id);
  const copy = pickOrderNotice("created", {
    packageId: order?.package_id,
    machineUnits: order?.machine_units ?? row.machineUnits,
    productName: null,
    orderId: row.id,
    publicCode: order?.public_code,
    handoff: order?.handoff,
  });
  pushTo(row.provider_id, {
    orderId: row.id,
    type: "order_created",
    title: copy.title,
    body: copy.body,
  });
  if (row.user_id && row.user_id !== row.provider_id) {
    pushTo(row.user_id, {
      orderId: row.id,
      type: "order_created",
      title: "Onay bekliyor",
      body: pendingCustomerHint(Boolean(order?.express), order?.respond_by),
    });
  }
}

export function notifyStatusChange(input: {
  row: OrderRow;
  from: OrderStatusId;
  next: OrderStatusId;
  actorId: string;
}) {
  const { row, from, next, actorId } = input;
  const customerId = row.user_id;
  const providerId = row.provider_id;
  const other = actorId === customerId ? providerId : customerId;
  const ctx = {
    packageId: row.package_id,
    machineUnits: row.machine_units,
    productName: null,
    orderId: row.id,
    publicCode: row.public_code,
    pickupWindow: next === "accepted" ? pickupWindowText(row.id) : null,
    handoff: row.handoff,
  };

  if (next === "accepted" || (next === "dropped_off" && from === "pending")) {
    if (customerId && customerId !== actorId) {
      const copy = pickOrderNotice("accepted", ctx);
      pushTo(customerId, {
        orderId: row.id,
        type: "order_accepted",
        title: copy.title,
        body: copy.body,
      });
    }
    return;
  }
  if (next === "dropped_off") return;
  if (next === "ready") {
    if (customerId && customerId !== actorId) {
      const copy = pickOrderNotice("ready", ctx);
      pushTo(customerId, {
        orderId: row.id,
        type: "order_ready",
        title: copy.title,
        body: copy.body,
      });
    }
    return;
  }
  if (next === "rejected") {
    const byCustomer = actorId === customerId;
    const copy = pickOrderNotice(byCustomer ? "cancelled" : "rejected", ctx);
    pushTo(other, {
      orderId: row.id,
      type: byCustomer ? "order_cancelled" : "order_rejected",
      title: copy.title,
      body: copy.body,
    });
    return;
  }
  if (next === "cancelled") {
    const copy = pickOrderNotice("cancelled", ctx);
    pushTo(other, {
      orderId: row.id,
      type: "order_cancelled",
      title: copy.title,
      body: copy.body,
    });
    return;
  }
  if (next === "completed") {
    const copy = pickOrderNotice("completed", ctx);
    pushTo(other, {
      orderId: row.id,
      type: "order_completed",
      title: copy.title,
      body: copy.body,
    });
  }
}

export function notifyHandoffCodeRotated(row: OrderRow, kind: "pickup" | "return", _code: string) {
  void _code;
  const label = kind === "pickup" ? "Alım" : "Teslim";
  pushTo(row.user_id, {
    orderId: row.id,
    type: "handoff_code",
    title: `${label} kodu yenilendi`,
    body: `${orderRef(row)}: ${label.toLocaleLowerCase("tr-TR")} kodun güncellendi. Yeni kodu sipariş ekranından hizmet verene söyle.`,
  });
}

export function notifyDeliveryOverrideOpened(row: OrderRow, disputeWindowEnd: string) {
  pushTo(row.user_id, {
    orderId: row.id,
    type: "delivery_override",
    title: "Kodsuz teslim bildirimi",
    body: `${orderRef(row)}: hizmet veren kod olmadan teslim bildirdi. ${new Date(disputeWindowEnd).toLocaleString("tr-TR", {
      timeZone: "Europe/Istanbul",
      day: "numeric",
      month: "long",
      hour: "2-digit",
      minute: "2-digit",
    })} tarihine kadar itiraz edebilirsin.`,
  });
}

/** Kapı kontrolü bitti: müşteri ya yeni tutarı ya da özeti onaylamalı (O2). */
export function notifyPickupSummaryReady(row: OrderRow, priceChange: { total: number } | null) {
  pushTo(row.user_id, {
    orderId: row.id,
    type: "order_pickup_summary",
    title: priceChange ? "Kapıda farklı boy: onayın gerekiyor" : "Kapı özeti hazır",
    body: priceChange
      ? `${orderRef(row)}: hizmet veren kapıda farklı boy/ek belirledi, yeni tutar ₺${priceChange.total}. Fotoğrafa bakıp onayla veya ücretsiz iptal et.`
      : `${orderRef(row)}: hizmet veren kapı fotoğrafını ve boyu gönderdi. Özeti onayla; sonra alım kodunu hizmet verene söyle.`,
  });
}

export function notifyRespondReminder(row: OrderRow) {
  pushTo(row.provider_id, {
    orderId: row.id,
    type: "order_respond_reminder",
    title: "Sipariş yanıt süresi",
    body: `${orderRef(row)}: yanıt süresinin yarısı doldu. Kabul veya red ver.`,
  });
}

export function notifyOrderExpired(row: OrderRow, alternativeProviderIds: string[]) {
  const alts = alternativeProviderIds.length
    ? ` Aynı pencere için ${alternativeProviderIds.length} hizmet veren daha müsait.`
    : "";
  pushTo(row.user_id, {
    orderId: row.id,
    type: "order_expired",
    title: "Yanıt gelmedi",
    body: `${orderRef(row)}: hizmet veren süresinde yanıt vermedi; sipariş iptal edildi, ayrılan tutar bakiyene döndü.${alts}`,
  });
}

const NO_SHOW_COPY: Record<
  "provider_no_show" | "customer_no_show" | "pickup_timeout",
  { customer: (ref: string) => string; provider: (ref: string) => string }
> = {
  provider_no_show: {
    customer: (ref) =>
      `${ref}: hizmet veren alım penceresinde gelmedi; sipariş ücretsiz iptal edildi, ayrılan tutar bakiyene döndü.`,
    provider: (ref) => `${ref}: alım penceresi geçti ve çamaşır alınmadı; sipariş otomatik iptal edildi.`,
  },
  customer_no_show: {
    customer: (ref) =>
      `${ref}: çamaşır alım penceresinde hizmet verene bırakılmadı; sipariş ücretsiz iptal edildi, ayrılan tutar bakiyene döndü.`,
    provider: (ref) => `${ref}: müşteri çamaşırı alım penceresinde getirmedi; sipariş otomatik iptal edildi.`,
  },
  pickup_timeout: {
    customer: (ref) =>
      `${ref}: kapı kontrolünden sonra alım kodu girilmedi; sipariş ücretsiz iptal edildi, ayrılan tutar bakiyene döndü.`,
    provider: (ref) => `${ref}: alım penceresi geçti, alım kodu girilmedi; sipariş otomatik iptal edildi.`,
  },
};

/** Alım penceresi geçti, çamaşır el değiştirmedi: metin kimin gelmediğine göre. */
export function notifyPickupNoShow(row: OrderRow, reason: keyof typeof NO_SHOW_COPY) {
  const copy = NO_SHOW_COPY[reason];
  pushTo(row.user_id, {
    orderId: row.id,
    type: "order_cancelled",
    title: "Alım yapılmadı",
    body: copy.customer(orderRef(row)),
  });
  pushTo(row.provider_id, {
    orderId: row.id,
    type: "order_cancelled",
    title: "Sipariş iptal edildi",
    body: copy.provider(orderRef(row)),
  });
}

export function notifyDisputeOpened(row: OrderRow) {
  pushTo(row.provider_id, {
    orderId: row.id,
    type: "dispute_opened",
    title: "İtiraz açıldı",
    body: `${orderRef(row)}: müşteri itiraz etti. Yönetim karar verene kadar ödeme bekletiliyor.`,
  });
}

/**
 * Y-N1: itiraz kapandı. Kritik tür (tercihle kapatılamaz); iki tarafa da sonuç gider.
 * `withdrawn`: açan geri çekti; `provider`/`customer`: süper admin kararı.
 */
export function notifyDisputeResolved(
  row: OrderRow,
  result: "withdrawn" | "provider" | "customer",
  scope: "override" | "completed" | "ready",
) {
  const ref = orderRef(row);
  if (result === "withdrawn") {
    pushTo(row.provider_id, {
      orderId: row.id,
      type: "dispute_resolved",
      title: "İtiraz geri çekildi",
      body: `${ref}: müşteri itirazını geri çekti.`,
    });
    return;
  }
  const customerBody =
    scope === "override"
      ? result === "provider"
        ? `${ref}: yönetim hizmet verenin kodsuz teslimini onayladı; sipariş tamamlandı.`
        : `${ref}: yönetim itirazını haklı buldu; kodsuz teslim iptal edildi, teslim kodunla yapılacak.`
      : scope === "completed"
        ? `${ref}: yönetim itirazını inceledi ve kapattı; bekletilen ödeme serbest bırakıldı.`
        : `${ref}: yönetim itirazını inceledi ve kapattı.`;
  const providerBody =
    scope === "override"
      ? result === "provider"
        ? `${ref}: yönetim kodsuz teslimini onayladı; kazancın bakiyene işlenecek.`
        : `${ref}: yönetim müşteriyi haklı buldu; teslimi müşterinin kodunu girerek tamamla.`
      : scope === "completed"
        ? `${ref}: yönetim itirazı kapattı; bekletilen kazancın serbest bırakıldı.`
        : `${ref}: yönetim itirazı kapattı.`;
  pushTo(row.user_id, { orderId: row.id, type: "dispute_resolved", title: "İtiraz sonuçlandı", body: customerBody });
  pushTo(row.provider_id, { orderId: row.id, type: "dispute_resolved", title: "İtiraz sonuçlandı", body: providerBody });
}

/** Serbest metni tek noktayla bitirir ("geliyor." + "." → "geliyor."). */
function sentence(text: string): string {
  const t = text.trim();
  return /[.!?…]$/.test(t) ? t : `${t}.`;
}

export function notifyOrderDelayed(row: OrderRow, nextDate: string, reason: string) {
  const label = formatDeliveryDayTr(nextDate);
  // BR-019: çamaşır henüz kapıdan alınmadıysa (accepted) ücretsiz iptal açık; sonrası için vaat etme.
  const freeCancel = row.status === "accepted" ? " İstersen ücretsiz iptal edebilirsin." : "";
  pushTo(row.user_id, {
    orderId: row.id,
    type: "order_delayed",
    title: "Teslim ertelendi",
    body: `${orderRef(row)} · yeni teslim: ${label}. Gerekçe: ${sentence(reason.slice(0, 120))}${freeCancel}`,
  });
}

/** Açık siparişi yoksa günde ~bir hatırlatma. GET kutusu açılınca yazılır. */
const NUDGE_GAP_MS = 18 * 60 * 60 * 1000;

/** "KL-ABCD siparişinde 3 yeni mesaj var." — okunmamış bildirim varsa sayıyı artırır (O3). */
function orderMessageBody(code: string | undefined, count: number) {
  const what = count > 1 ? `${count} yeni mesaj` : "yeni bir mesaj";
  return code ? `${code} siparişinde ${what} var.` : `Siparişinde ${what} var.`;
}

export function notifyOrderMessage(userId: string | null | undefined, orderId: string, publicCode?: string | null) {
  const code = publicCode?.trim();
  if (userId) {
    try {
      const open = findUnreadOrderNotification(userId, orderId, "order_message");
      if (open) {
        const prev = Number(/(\d+) yeni mesaj/.exec(open.body)?.[1] ?? 1);
        refreshNotification(open.id, orderMessageBody(code, prev + 1), new Date().toISOString());
        return;
      }
    } catch (e) {
      logger.error({ err: e }, "Mesaj bildirimi gruplanamadı.");
    }
  }
  pushTo(userId, {
    orderId,
    type: "order_message",
    title: "Yeni mesaj",
    body: orderMessageBody(code, 1),
  });
}

export function maybeEngagementNudge(user: AuthUser) {
  if (user.role !== "customer") return;
  if (customerHasOpenOrder(user.id)) return;
  const last = latestNotificationOfType(user.id, "nudge");
  if (last && Date.now() - Date.parse(last.created_at) < NUDGE_GAP_MS) return;
  const copy = pickNudgeCopy(last?.title);
  pushTo(user.id, {
    type: "nudge",
    title: copy.title,
    body: copy.body,
  });
}

export function listMyNotifications(user: AuthUser, unreadOnly = false, withNudge = true) {
  if (withNudge) maybeEngagementNudge(user);
  return {
    notifications: listNotificationsForUser(user.id, unreadOnly).map(toPublic),
    unread: countUnread(user.id),
  };
}

export function readNotification(user: AuthUser, id: string) {
  const row = getNotification(id);
  if (!row || row.user_id !== user.id) {
    throw new ApiError(404, "Bildirim yok.", "NOT_FOUND");
  }
  markNotificationRead(id, user.id, new Date().toISOString());
  return listMyNotifications(user, false, false);
}

export function readAllNotifications(user: AuthUser) {
  markAllNotificationsRead(user.id, new Date().toISOString());
  return listMyNotifications(user, false, false);
}
