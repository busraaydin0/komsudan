import { DEMO_DELAY_RATE, DEMO_UNANSWERED_RATE } from "@/lib/admin/thresholds";
import type { AuthUser } from "@/lib/auth/types";
import { assertStaffAdmin } from "@/lib/auth/staff";
import { assertSuperAdmin } from "@/lib/auth/superAdmin";
import { istanbulMonthRange, istanbulYearMonth, isYearMonth } from "@/lib/capacity/istanbul";
import { pickupInstantIso } from "@/lib/scheduling/windows";
import {
  getAdminProviderRow,
  getCapturedPaymentSums,
  getDisputeCountInRange,
  getMonthCountsAll,
  getOccupancyAvg,
  getProviderMonthCounts,
  getRepeatCustomerCounts,
  getReviewAvgInRange,
  insertAdminAudit,
  listAdminAuditForTarget,
  listAdminProviderRows,
  listCompletedDeliveries,
  listOpenDisputesForAdmin,
  listPendingOverrides,
  setProviderSuspended,
  type AdminAuditRow,
  type CompletedDeliveryRow,
} from "@/lib/db/admin";
import { ApiError } from "@/lib/errors";

export type AdminProviderListItem = {
  id: string;
  name: string;
  neighborhood: string | null;
  paused: boolean;
  suspended: boolean;
  suspendedAt: string | null;
  suspendedReason: string | null;
  attention: boolean;
  /** Rozetin gerekçesi, ör. ["cevapsız %20", "gecikme %33"]. */
  attentionReasons: string[];
};

export type ProviderMonthlyProfile = {
  providerId: string;
  name: string;
  month: string;
  orderCount: number;
  completed: number;
  customerCancelled: number;
  providerRejected: number;
  unanswered: number;
  delayed: number;
  delayedExpress: number;
  averageRating: number;
  disputeCount: number;
  revenue: number;
  commission: number;
  averageOccupancy: number;
};

export type PilotKpiSummary = {
  month: string;
  repeatOrderRate: number;
  customerCancelRate: number;
  providerRejectRate: number;
  unansweredRate: number;
  avgDeliveryDeltaHours: number;
  totalOrders: number;
  totalCommission: number;
};

function parseMonth(raw?: string | null): string {
  const month = raw?.trim() || istanbulYearMonth();
  if (!isYearMonth(month)) {
    throw new ApiError(400, "Ay YYYY-MM olmalı.", "VALIDATION_ERROR");
  }
  return month;
}

function ratio(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return part / whole;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Gün sonu: randevu kaydı olmayan eski siparişlerde söz, o günün bitişi sayılır. */
const FALLBACK_WINDOW_END = "23:59";

/** Teslim sapması (saat): + geç, − erken. Söz = ilk söz verilen gün + teslim penceresi sonu. */
export function deliveryDeviationHours(row: CompletedDeliveryRow): number {
  const promised = pickupInstantIso(
    row.promised_delivery_date,
    row.delivery_window_end ?? FALLBACK_WINDOW_END,
  ).getTime();
  return (Date.parse(row.completed_at) - promised) / 3_600_000;
}

function avgDeliveryHours(rows: CompletedDeliveryRow[]): number {
  if (rows.length === 0) return 0;
  const sum = rows.reduce((acc, row) => acc + deliveryDeviationHours(row), 0);
  return round1(sum / rows.length);
}

/** "%17" — Türkçe yüzde yazımı. */
export function formatPercentTr(rate: number): string {
  return `%${Math.round(rate * 100)}`;
}

export function attentionReasonsFor(
  orderCount: number,
  unanswered: number,
  completed: number,
  delayed: number,
): string[] {
  if (orderCount <= 0) return [];
  const reasons: string[] = [];
  const unansweredRate = ratio(unanswered, orderCount);
  if (unansweredRate >= DEMO_UNANSWERED_RATE) reasons.push(`cevapsız ${formatPercentTr(unansweredRate)}`);
  const delayRate = ratio(delayed, completed);
  if (completed > 0 && delayRate >= DEMO_DELAY_RATE) reasons.push(`gecikme ${formatPercentTr(delayRate)}`);
  return reasons;
}

export function listAdminProviders(actor: AuthUser, month?: string | null): AdminProviderListItem[] {
  assertStaffAdmin(actor);
  const range = istanbulMonthRange(parseMonth(month));
  return listAdminProviderRows().map((row) => {
    const counts = getProviderMonthCounts(row.user_id, range.startIso, range.endIso);
    const reasons = attentionReasonsFor(counts.order_count, counts.unanswered, counts.completed, counts.delayed);
    return {
      id: row.user_id,
      name: row.full_name,
      neighborhood: row.neighborhood,
      paused: row.status === "paused",
      suspended: Boolean(row.suspended),
      suspendedAt: row.suspended_at,
      suspendedReason: row.suspended_reason,
      attention: reasons.length > 0,
      attentionReasons: reasons,
    };
  });
}

export function getProviderMonthlyProfile(
  actor: AuthUser,
  providerId: string,
  month?: string | null,
): ProviderMonthlyProfile {
  assertStaffAdmin(actor);
  const row = getAdminProviderRow(providerId);
  if (!row) throw new ApiError(404, "Hizmet veren bulunamadı.", "NOT_FOUND");
  const parsed = parseMonth(month);
  const range = istanbulMonthRange(parsed);
  const counts = getProviderMonthCounts(providerId, range.startIso, range.endIso);
  const pay = getCapturedPaymentSums(range.startIso, range.endIso, providerId);
  const rating = getReviewAvgInRange(providerId, range.startIso, range.endIso);
  return {
    providerId,
    name: row.full_name,
    month: parsed,
    orderCount: counts.order_count,
    completed: counts.completed,
    customerCancelled: counts.customer_cancelled,
    providerRejected: counts.provider_rejected,
    unanswered: counts.unanswered,
    delayed: counts.delayed,
    delayedExpress: counts.delayed_express,
    averageRating: rating == null ? 0 : round1(rating),
    disputeCount: getDisputeCountInRange(providerId, range.startIso, range.endIso),
    revenue: pay.revenue,
    commission: pay.commission,
    averageOccupancy: round4(getOccupancyAvg(providerId, range.startDate, range.lastDate)),
  };
}

export function getPilotKpi(actor: AuthUser, month?: string | null): PilotKpiSummary {
  assertStaffAdmin(actor);
  const parsed = parseMonth(month);
  const range = istanbulMonthRange(parsed);
  const counts = getMonthCountsAll(range.startIso, range.endIso);
  const repeat = getRepeatCustomerCounts(range.startIso, range.endIso);
  const pay = getCapturedPaymentSums(range.startIso, range.endIso);
  const deliveries = listCompletedDeliveries(range.startIso, range.endIso);
  return {
    month: parsed,
    repeatOrderRate: round4(ratio(repeat.repeaters, repeat.customers)),
    customerCancelRate: round4(ratio(counts.customer_cancelled, counts.order_count)),
    providerRejectRate: round4(ratio(counts.provider_rejected, counts.order_count)),
    unansweredRate: round4(ratio(counts.unanswered, counts.order_count)),
    avgDeliveryDeltaHours: avgDeliveryHours(deliveries),
    totalOrders: counts.order_count,
    totalCommission: pay.commission,
  };
}

export function setProviderSuspend(
  actor: AuthUser,
  providerId: string,
  input: { suspended: boolean; reason: string },
) {
  assertStaffAdmin(actor);
  const row = getAdminProviderRow(providerId);
  if (!row) throw new ApiError(404, "Hizmet veren bulunamadı.", "NOT_FOUND");
  const reason = input.reason.trim();
  if (!reason) throw new ApiError(400, "Neden zorunlu.", "VALIDATION_ERROR");
  const at = new Date().toISOString();
  setProviderSuspended(providerId, { suspended: input.suspended, reason, at });
  const audit = insertAdminAudit({
    actorId: actor.id,
    action: input.suspended ? "provider_suspend" : "provider_unsuspend",
    targetType: "provider",
    targetId: providerId,
    reason,
    at,
  });
  const next = getAdminProviderRow(providerId)!;
  return {
    provider: {
      id: next.user_id,
      name: next.full_name,
      suspended: Boolean(next.suspended),
      suspendedAt: next.suspended_at,
      suspendedReason: next.suspended_reason,
    },
    audit: toPublicAudit(audit),
  };
}

export function listProviderAudit(actor: AuthUser, providerId: string) {
  assertStaffAdmin(actor);
  return listAdminAuditForTarget(providerId).map(toPublicAudit);
}

function toPublicAudit(row: AdminAuditRow) {
  return {
    id: row.id,
    actorId: row.actor_id,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    reason: row.reason,
    createdAt: row.created_at,
  };
}

export type AdminOverrideItem = {
  id: string;
  orderId: string;
  publicCode: string | null;
  providerName: string | null;
  customerName: string | null;
  photoUrl: string;
  note: string;
  createdAt: string;
  disputeWindowEnd: string | null;
  hasOpenDispute: boolean;
};

export type AdminDisputeItem = {
  id: string;
  orderId: string;
  publicCode: string | null;
  orderStatus: string;
  openerRole: string;
  reason: string;
  createdAt: string;
  providerName: string | null;
  customerName: string | null;
};

/** Süper admin karar kuyruğu: bekleyen kodsuz teslim talepleri ve açık itirazlar. */
export function getAdminDecisionQueue(actor: AuthUser): {
  overrides: AdminOverrideItem[];
  disputes: AdminDisputeItem[];
} {
  assertSuperAdmin(actor);
  return {
    overrides: listPendingOverrides().map((row) => ({
      id: row.id,
      orderId: row.order_id,
      publicCode: row.public_code,
      providerName: row.provider_name,
      customerName: row.customer_name,
      photoUrl: `/api/photos/${row.photo_id}`,
      note: row.note,
      createdAt: row.created_at,
      disputeWindowEnd: row.dispute_window_end,
      hasOpenDispute: Boolean(row.open_dispute),
    })),
    disputes: listOpenDisputesForAdmin().map((row) => ({
      id: row.id,
      orderId: row.order_id,
      publicCode: row.public_code,
      orderStatus: row.order_status,
      openerRole: row.opener_role,
      reason: row.reason,
      createdAt: row.created_at,
      providerName: row.provider_name,
      customerName: row.customer_name,
    })),
  };
}
