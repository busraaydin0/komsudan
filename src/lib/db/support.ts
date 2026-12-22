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
              COALESCE(NULLIF(u.full_name, ''), NULLIF(u.name, '')) AS user_name, u.phone AS user_phone
       FROM support_requests s LEFT JOIN users u ON u.id = s.user_id
       ORDER BY s.created_at DESC LIMIT ?`,
    )
    .all(limit) as SupportRequestRow[];
}
