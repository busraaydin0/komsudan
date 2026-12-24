import { randomUUID } from "node:crypto";
import type { AuthUser } from "@/lib/auth/types";
import {
  getOrderRow,
  recordTransition,
  runOrderTx,
  updateOrderStatus,
  type OrderRow,
} from "@/lib/db/orders";
import { getPendingEarningForOrder, setPendingEarningHeld } from "@/lib/db/wallets";
import { getDeliveryOverrideByOrder } from "@/lib/db/deliveryOverride";
import {
  getDispute,
  getOpenDisputeForOrder,
  insertDispute,
  listDisputesAll,
  listDisputesForOrder,
  listDisputesForParty,
  resolveDispute as resolveDisputeRow,
  type DisputeOpenerRole,
  type DisputeRow,
} from "@/lib/db/disputes";
import {
  assertCustomerAction,
  assertOrderVisible,
  isAdminActor,
  isOrderParty,
} from "@/lib/orders/orderAuth";
import { assertSuperAdmin } from "@/lib/auth/superAdmin";
import { ApiError } from "@/lib/errors";
import type { OrderDisputeState } from "@/lib/types";
import { notifyDisputeOpened, notifyDisputeResolved } from "@/lib/services/notificationService";
import { approveOverrideCompletion, rejectOverrideCompletion } from "@/lib/services/overrideCompletion";

/** Admin kararı: `provider` → kodsuz teslim onaylanır; `customer` → sipariş kodlu teslime (`ready`) döner. */
export type DisputeOutcome = "provider" | "customer";

export type PublicDispute = {
  id: string;
  orderId: string;
  openedBy: string;
  openerRole: DisputeOpenerRole;
  reason: string;
  status: "open" | "resolved";
  createdAt: string;
  resolvedAt: string | null;
};

function toPublic(row: DisputeRow): PublicDispute {
  return {
    id: row.id,
    orderId: row.order_id,
    openedBy: row.opened_by,
    openerRole: row.opener_role,
    reason: row.reason,
    status: row.status,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
  };
}

function requireOrderParty(user: AuthUser, orderId: string) {
  const row = getOrderRow(orderId);
  if (!row || !isOrderParty(user, row)) {
    throw new ApiError(404, "Sipariş yok.", "NOT_FOUND");
  }
  return row;
}

function openerRoleFor(user: AuthUser, order: { user_id: string | null; provider_id: string }): DisputeOpenerRole {
  if (isAdminActor(user)) return "admin";
  if (order.provider_id === user.id) return "provider";
  return "customer";
}

type DisputeWindow = { kind: "ready" | "admin_pending" | "completed"; until: string | null };

/** İtiraz yalnız hazır, süresi dolmamış kodsuz teslim ve kazancı henüz bakiyeye geçmemiş tamamlanmış siparişte. */
function disputeWindow(row: OrderRow, nowMs: number): DisputeWindow | null {
  if (row.status === "ready") {
    // Y-N4: kodsuz teslim itirazla reddedildiyse (müşteri haklı) sipariş kodlu teslim bekler; yeni itiraz konusu yok.
    if (getDeliveryOverrideByOrder(row.id)?.status === "rejected") return null;
    return { kind: "ready", until: null };
  }
  if (row.status === "admin_pending") {
    if (!row.dispute_window_end || nowMs > Date.parse(row.dispute_window_end)) return null;
    return { kind: "admin_pending", until: row.dispute_window_end };
  }
  if (row.status === "completed") {
    const pe = getPendingEarningForOrder(row.id);
    if (!pe || pe.released_at || nowMs >= Date.parse(pe.available_at)) return null;
    return { kind: "completed", until: pe.available_at };
  }
  return null;
}

export function disputeStateForOrder(row: OrderRow, nowMs = Date.now()): OrderDisputeState {
  const open = getOpenDisputeForOrder(row.id);
  const win = disputeWindow(row, nowMs);
  return {
    openId: open?.id ?? null,
    openedBy: open?.opened_by ?? null,
    canOpen: !open && Boolean(win),
    openUntil: win?.until ?? null,
  };
}

export function openDispute(user: AuthUser, orderId: string, reason: string): PublicDispute {
  const order = getOrderRow(orderId);
  assertOrderVisible(user, order);
  if (!order) throw new ApiError(404, "Sipariş yok.", "NOT_FOUND");
  assertCustomerAction(user, order);
  if (getOpenDisputeForOrder(orderId)) {
    throw new ApiError(409, "Bu siparişte açık itiraz zaten var.", "CONFLICT");
  }
  const win = disputeWindow(order, Date.now());
  if (!win) throw new ApiError(409, "Bu aşamada itiraz açılamaz.", "INVALID_TRANSITION");
  const now = new Date().toISOString();
  const row: DisputeRow = {
    id: `d-${randomUUID().slice(0, 10)}`,
    order_id: orderId,
    opened_by: user.id,
    opener_role: openerRoleFor(user, order),
    reason: reason.trim(),
    status: "open",
    created_at: now,
    resolved_at: null,
  };
  runOrderTx(() => {
    insertDispute(row);
    if (win.kind === "admin_pending") {
      // Spec §5: itiraz → DISPUTED; admin bekletmesi açık kalır, para bloke.
      updateOrderStatus({ id: orderId, status: "disputed", updatedAt: now });
      recordTransition({
        orderId,
        fromStatus: "admin_pending",
        toStatus: "disputed",
        actorId: user.id,
        actorRole: user.role,
        note: "dispute_opened",
        at: now,
      });
    }
    if (win.kind === "completed") setPendingEarningHeld(orderId, true);
  });
  notifyDisputeOpened(order);
  return toPublic(row);
}

export function listDisputesOnOrder(user: AuthUser, orderId: string): PublicDispute[] {
  requireOrderParty(user, orderId);
  return listDisputesForOrder(orderId).map(toPublic);
}

export function listMyDisputes(user: AuthUser): PublicDispute[] {
  const rows = isAdminActor(user) ? listDisputesAll() : listDisputesForParty(user.id);
  return rows.map(toPublic);
}

/**
 * İtirazı kapatır. Yalnız super_admin karar verir; açan kişi kendi itirazını geri çekebilir.
 * Şikâyet edilen taraf (veren) itirazı kapatamaz.
 */
export function resolveDispute(user: AuthUser, id: string, outcome: DisputeOutcome = "provider"): PublicDispute {
  const existing = getDispute(id);
  if (!existing) throw new ApiError(404, "İtiraz yok.", "NOT_FOUND");
  const order = requireOrderParty(user, existing.order_id);
  if (existing.status === "resolved") {
    throw new ApiError(409, "İtiraz zaten kapandı.", "CONFLICT");
  }
  const withdraw = !isAdminActor(user) && existing.opened_by === user.id;
  if (!withdraw) assertSuperAdmin(user);

  const at = new Date().toISOString();
  const actor = { id: user.id, role: user.role };
  runOrderTx(() => {
    if (!resolveDisputeRow(id, at)) {
      throw new ApiError(409, "İtiraz zaten kapandı.", "CONFLICT");
    }
    if (order.status === "disputed") {
      if (withdraw) {
        updateOrderStatus({ id: order.id, status: "admin_pending", updatedAt: at });
        recordTransition({
          orderId: order.id,
          fromStatus: "disputed",
          toStatus: "admin_pending",
          actorId: user.id,
          actorRole: user.role,
          note: "dispute_withdrawn",
          at,
        });
      } else if (outcome === "provider") {
        approveOverrideCompletion(order.id, actor, `itiraz kararı: ${existing.id}`, at);
      } else {
        rejectOverrideCompletion(order.id, actor, `itiraz kararı: ${existing.id}`, at);
      }
    }
    // Tamamlanmış siparişte bloke kalkar; iade gerekiyorsa admin elle yapar (pilot kapsamı).
    if (order.status === "completed") setPendingEarningHeld(order.id, false);
  });
  const scope = order.status === "disputed" ? "override" : order.status === "completed" ? "completed" : "ready";
  notifyDisputeResolved(getOrderRow(order.id) ?? order, withdraw ? "withdrawn" : outcome, scope);
  return toPublic({ ...existing, status: "resolved", resolved_at: at });
}
