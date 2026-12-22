import { randomUUID } from "node:crypto";
import { db } from "./client";

export type SupportRequestRow = {
  id: string;
  user_id: string;
  topic: string;
  message: string;
  order_code: string | null;
  status: "open" | "closed";
  created_at: string;
  staff_reply: string | null;
  replied_at: string | null;
  closed_at: string | null;
  user_name: string | null;
  user_phone: string | null;
};

export function insertSupportRequest(input: {
  userId: string;
  topic: string;
  message: string;
  orderCode: string | null;
  at: string;
}) {
  const id = `sr-${randomUUID().slice(0, 12)}`;
  db()
    .prepare(
      `INSERT INTO support_requests (id, user_id, topic, message, order_code, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'open', ?)`,
    )
    .run(id, input.userId, input.topic, input.message, input.orderCode, input.at);
  return id;
}

export function countSupportRequestsSince(userId: string, sinceIso: string): number {
  const row = db()
    .prepare(`SELECT COUNT(*) AS n FROM support_requests WHERE user_id = ? AND created_at >= ?`)
    .get(userId, sinceIso) as { n: number };
  return row.n;
}

export function listSupportRequests(limit = 100): SupportRequestRow[] {
  return db()
    .prepare(
      `SELECT s.id, s.user_id, s.topic, s.message, s.order_code, s.status, s.created_at,
              s.staff_reply, s.replied_at, s.closed_at,
              COALESCE(NULLIF(u.full_name, ''), NULLIF(u.name, '')) AS user_name, u.phone AS user_phone
       FROM support_requests s LEFT JOIN users u ON u.id = s.user_id
       ORDER BY CASE WHEN s.status = 'open' THEN 0 ELSE 1 END, s.created_at DESC LIMIT ?`,
    )
    .all(limit) as SupportRequestRow[];
}

export function getSupportRequest(id: string): SupportRequestRow | undefined {
  return db()
    .prepare(
      `SELECT s.id, s.user_id, s.topic, s.message, s.order_code, s.status, s.created_at,
              s.staff_reply, s.replied_at, s.closed_at,
              COALESCE(NULLIF(u.full_name, ''), NULLIF(u.name, '')) AS user_name, u.phone AS user_phone
       FROM support_requests s LEFT JOIN users u ON u.id = s.user_id WHERE s.id = ?`,
    )
    .get(id) as SupportRequestRow | undefined;
}

export function listSupportRequestsOfUser(userId: string, limit = 20): SupportRequestRow[] {
  return db()
    .prepare(
      `SELECT s.id, s.user_id, s.topic, s.message, s.order_code, s.status, s.created_at,
              s.staff_reply, s.replied_at, s.closed_at, NULL AS user_name, NULL AS user_phone
       FROM support_requests s WHERE s.user_id = ? ORDER BY s.created_at DESC LIMIT ?`,
    )
    .all(userId, limit) as SupportRequestRow[];
}

export function updateSupportRequest(input: {
  id: string;
  reply: string | null;
  close: boolean;
  staffId: string;
  at: string;
}) {
  db()
    .prepare(
      `UPDATE support_requests SET
         staff_reply = CASE
           WHEN @reply IS NULL THEN staff_reply
           WHEN staff_reply IS NULL THEN @reply
           ELSE staff_reply || char(10) || char(10) || @reply
         END,
         replied_at = CASE WHEN @reply IS NULL THEN replied_at ELSE @at END,
         replied_by = CASE WHEN @reply IS NULL THEN replied_by ELSE @staffId END,
         status = CASE WHEN @close = 1 THEN 'closed' ELSE status END,
         closed_at = CASE WHEN @close = 1 THEN COALESCE(closed_at, @at) ELSE closed_at END
       WHERE id = @id`,
    )
    .run({ id: input.id, reply: input.reply, close: input.close ? 1 : 0, staffId: input.staffId, at: input.at });
}
