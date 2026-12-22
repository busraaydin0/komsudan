import { ApiError } from "@/lib/errors";
import type { AuthUser } from "@/lib/auth/types";
import { assertStaffAdmin } from "@/lib/auth/staff";
import { db } from "@/lib/db/client";
import {
  blockBetween,
  countReportsSince,
  deleteBlock,
  insertBlock,
  insertProviderReport,
  listBlockedIds,
  listBlockRows,
  listProviderReportRows,
  setProviderReportStatus,
} from "@/lib/db/userControls";
import { REPORT_REASON_LABELS, type ReportReason, type ReportStatus } from "@/lib/userControls";

function assertProviderExists(providerId: string) {
  const row = db().prepare(`SELECT id FROM providers WHERE id = ?`).get(providerId);
  if (!row) throw new ApiError(404, "Hizmet veren bulunamadı.", "NOT_FOUND");
}

export function blockProvider(user: AuthUser, providerId: string) {
  if (providerId === user.id) throw new ApiError(400, "Kendini engelleyemezsin.", "VALIDATION_ERROR");
  assertProviderExists(providerId);
  insertBlock(user.id, providerId);
  return listMyBlocks(user);
}

export function unblockProvider(user: AuthUser, providerId: string) {
  deleteBlock(user.id, providerId);
  return listMyBlocks(user);
}

export function listMyBlocks(user: AuthUser) {
  return listBlockRows(user.id).map((r) => ({ providerId: r.blocked_id, name: r.name, blockedAt: r.created_at }));
}

/** Katalog/yakındakiler: izleyicinin engellediği verenler gizlenir. */
export function blockedIdsFor(viewerId: string | null | undefined): Set<string> {
  return new Set(viewerId ? listBlockedIds(viewerId) : []);
}

/** createOrder: engelli çift arasında yeni sipariş açılmaz. */
export function assertNotBlocked(userId: string, providerId: string) {
  if (blockBetween(userId, providerId)) {
    throw new ApiError(409, "Bu hizmet veren engelli; yeni sipariş açılamaz.", "BLOCKED");
  }
}

/**
 * Mesaj: engel yalnız engelden SONRA açılan siparişlerin yazışmasını kapatır.
 * Engelden önceki siparişin hattı açık kalır; teslim/iade koordinasyonu yarıda kalmasın.
 */
export function assertMessagingAllowed(order: { user_id: string | null; provider_id: string; created_at: string }) {
  if (!order.user_id) return;
  const at = blockBetween(order.user_id, order.provider_id);
  if (at && order.created_at > at) {
    throw new ApiError(409, "Engellenen kişiyle yeni yazışma açılamaz.", "BLOCKED");
  }
}

const REPORT_GAP_MS = 24 * 60 * 60 * 1000;

export function reportProvider(user: AuthUser, providerId: string, input: { reason: ReportReason; note?: string }) {
  if (providerId === user.id) throw new ApiError(400, "Kendini şikâyet edemezsin.", "VALIDATION_ERROR");
  assertProviderExists(providerId);
  if (countReportsSince(user.id, providerId, new Date(Date.now() - REPORT_GAP_MS).toISOString()) > 0) {
    throw new ApiError(429, "Bu hizmet veren için bugün zaten şikâyet ettin.", "RATE_LIMIT");
  }
  const row = insertProviderReport({
    reporterId: user.id,
    providerId,
    reason: input.reason,
    note: (input.note ?? "").trim().slice(0, 500),
  });
  return { id: row.id, status: row.status };
}

export function listProviderReports(user: AuthUser) {
  assertStaffAdmin(user);
  return listProviderReportRows().map((r) => ({
    id: r.id,
    providerId: r.provider_id,
    providerName: r.provider_name,
    reporterName: r.reporter_name,
    reason: r.reason as ReportReason,
    reasonLabel: REPORT_REASON_LABELS[r.reason as ReportReason] ?? r.reason,
    note: r.note,
    status: r.status as ReportStatus,
    createdAt: r.created_at,
  }));
}

export function updateProviderReport(user: AuthUser, id: string, status: ReportStatus) {
  assertStaffAdmin(user);
  if (!setProviderReportStatus(id, status)) throw new ApiError(404, "Şikâyet bulunamadı.", "NOT_FOUND");
  return listProviderReports(user);
}
