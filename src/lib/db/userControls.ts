import { randomUUID } from "node:crypto";
import { db } from "./client";

export type ProviderReportRow = {
  id: string;
  reporter_id: string;
  provider_id: string;
  reason: string;
  note: string;
  status: string;
  created_at: string;
};

/* ---------- engelleme ---------- */

export function insertBlock(userId: string, blockedId: string) {
  db()
    .prepare(
      `INSERT OR IGNORE INTO user_blocks (user_id, blocked_id, created_at) VALUES (?, ?, ?)`,
    )
    .run(userId, blockedId, new Date().toISOString());
}

export function deleteBlock(userId: string, blockedId: string) {
  return db().prepare(`DELETE FROM user_blocks WHERE user_id = ? AND blocked_id = ?`).run(userId, blockedId).changes;
}

export function listBlockedIds(userId: string): string[] {
  return (
    db().prepare(`SELECT blocked_id FROM user_blocks WHERE user_id = ?`).all(userId) as { blocked_id: string }[]
  ).map((r) => r.blocked_id);
}

export function listBlockRows(userId: string) {
  return db()
    .prepare(
      `SELECT b.blocked_id, b.created_at, COALESCE(NULLIF(u.full_name, ''), NULLIF(u.name, ''), b.blocked_id) AS name
       FROM user_blocks b LEFT JOIN users u ON u.id = b.blocked_id
       WHERE b.user_id = ? ORDER BY b.created_at DESC`,
    )
    .all(userId) as { blocked_id: string; created_at: string; name: string }[];
}

/** İki yönlü: a b'yi veya b a'yı engellediyse engel zamanı (en erken). */
export function blockBetween(a: string, b: string): string | null {
  const row = db()
    .prepare(
      `SELECT MIN(created_at) AS at FROM user_blocks
       WHERE (user_id = ? AND blocked_id = ?) OR (user_id = ? AND blocked_id = ?)`,
    )
    .get(a, b, b, a) as { at: string | null };
  return row.at;
}

/* ---------- şikâyet ---------- */

export function insertProviderReport(input: {
  reporterId: string;
  providerId: string;
  reason: string;
  note: string;
}): ProviderReportRow {
  const row: ProviderReportRow = {
    id: `rep-${randomUUID().slice(0, 10)}`,
    reporter_id: input.reporterId,
    provider_id: input.providerId,
    reason: input.reason,
    note: input.note,
    status: "open",
    created_at: new Date().toISOString(),
  };
  db()
    .prepare(
      `INSERT INTO provider_reports (id, reporter_id, provider_id, reason, note, status, created_at)
       VALUES (@id, @reporter_id, @provider_id, @reason, @note, @status, @created_at)`,
    )
    .run(row);
  return row;
}

export function countReportsSince(reporterId: string, providerId: string, sinceIso: string) {
  return (
    db()
      .prepare(
        `SELECT COUNT(*) AS n FROM provider_reports WHERE reporter_id = ? AND provider_id = ? AND created_at >= ?`,
      )
      .get(reporterId, providerId, sinceIso) as { n: number }
  ).n;
}

export function listProviderReportRows(limit = 100) {
  return db()
    .prepare(
      `SELECT r.*,
         COALESCE(NULLIF(ru.full_name, ''), NULLIF(ru.name, ''), 'Müşteri') AS reporter_name,
         COALESCE(NULLIF(pu.full_name, ''), NULLIF(pu.name, ''), r.provider_id) AS provider_name
       FROM provider_reports r
       LEFT JOIN users ru ON ru.id = r.reporter_id
       LEFT JOIN users pu ON pu.id = r.provider_id
       ORDER BY CASE r.status WHEN 'open' THEN 0 ELSE 1 END, r.created_at DESC
       LIMIT ?`,
    )
    .all(limit) as (ProviderReportRow & { reporter_name: string; provider_name: string })[];
}

export function setProviderReportStatus(id: string, status: string) {
  return db().prepare(`UPDATE provider_reports SET status = ? WHERE id = ?`).run(status, id).changes;
}

/* ---------- bildirim tercihleri ---------- */

export function getNotificationPrefsRaw(userId: string): string | null {
  const row = db().prepare(`SELECT notification_prefs FROM users WHERE id = ?`).get(userId) as
    | { notification_prefs: string | null }
    | undefined;
  return row?.notification_prefs ?? null;
}

export function setNotificationPrefsRaw(userId: string, json: string) {
  db()
    .prepare(`UPDATE users SET notification_prefs = ?, updated_at = ? WHERE id = ?`)
    .run(json, new Date().toISOString(), userId);
}

/* ---------- dışa aktarma limiti ---------- */

export function countExportsSince(userId: string, sinceIso: string) {
  return (
    db()
      .prepare(`SELECT COUNT(*) AS n FROM account_exports WHERE user_id = ? AND created_at >= ?`)
      .get(userId, sinceIso) as { n: number }
  ).n;
}

export function insertExportLog(userId: string) {
  db().prepare(`INSERT INTO account_exports (user_id, created_at) VALUES (?, ?)`).run(userId, new Date().toISOString());
}

/* ---------- telefon ---------- */

export function updateUserPhone(userId: string, phone: string) {
  db().prepare(`UPDATE users SET phone = ?, updated_at = ? WHERE id = ?`).run(phone, new Date().toISOString(), userId);
}
