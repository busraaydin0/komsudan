import { ApiError } from "@/lib/errors";
import type { AuthUser } from "@/lib/auth/types";
import { assertStaffAdmin } from "@/lib/auth/staff";
import {
  countSupportRequestsSince,
  getSupportRequest,
  insertSupportRequest,
  listSupportRequests,
  listSupportRequestsOfUser,
  updateSupportRequest,
  type SupportRequestRow,
} from "@/lib/db/support";
import { insertNotification } from "@/lib/db/notifications";
import { logger } from "@/lib/logger";
import { maskPhone } from "@/lib/phone";
import { parseValue } from "@/lib/validation/parse";
import { supportReplySchema, supportRequestSchema } from "@/lib/validation/support.schema";

export const SUPPORT_PER_HOUR = 5;

export function createSupportRequest(user: AuthUser, raw: unknown, now = new Date()) {
  const input = parseValue(raw, supportRequestSchema);
  const since = new Date(now.getTime() - 3_600_000).toISOString();
  if (countSupportRequestsSince(user.id, since) >= SUPPORT_PER_HOUR) {
    throw new ApiError(429, "Saatte en fazla 5 destek talebi gönderebilirsin.", "SUPPORT_RATE_LIMIT");
  }
  const id = insertSupportRequest({
    userId: user.id,
    topic: input.topic,
    message: input.message,
    orderCode: input.orderCode ? input.orderCode.toUpperCase() : null,
    at: now.toISOString(),
  });
  return { id };
}

export type SupportRequestItem = {
  id: string;
  topic: string;
  message: string;
  orderCode: string | null;
  status: "open" | "closed";
  createdAt: string;
  staffReply: string | null;
  repliedAt: string | null;
  closedAt: string | null;
};

export type StaffSupportRequestItem = SupportRequestItem & {
  userName: string;
  userPhone: string;
};

function toItem(r: SupportRequestRow): SupportRequestItem {
  return {
    id: r.id,
    topic: r.topic,
    message: r.message,
    orderCode: r.order_code,
    status: r.status,
    createdAt: r.created_at,
    staffReply: r.staff_reply,
    repliedAt: r.replied_at,
    closedAt: r.closed_at,
  };
}

function toStaffItem(r: SupportRequestRow): StaffSupportRequestItem {
  return {
    ...toItem(r),
    userName: r.user_name ?? "Adsız kullanıcı",
    userPhone: r.user_phone && !r.user_phone.startsWith("deleted:") ? maskPhone(r.user_phone) : "—",
  };
}

export function listSupportRequestsForStaff(user: AuthUser): StaffSupportRequestItem[] {
  assertStaffAdmin(user);
  return listSupportRequests().map(toStaffItem);
}

/** Kullanıcının kendi talepleri ve yönetim yanıtları ("Taleplerim"). */
export function listMySupportRequests(user: AuthUser): SupportRequestItem[] {
  return listSupportRequestsOfUser(user.id).map(toItem);
}

/** Yönetim: talebe yanıt yaz ve/veya kapat. Yanıt kullanıcıya bildirim olarak gider. */
export function respondToSupportRequest(
  staff: AuthUser,
  id: string,
  raw: unknown,
  now = new Date(),
): StaffSupportRequestItem {
  assertStaffAdmin(staff);
  const input = parseValue(raw, supportReplySchema);
  const row = getSupportRequest(id);
  if (!row) throw new ApiError(404, "Destek talebi bulunamadı.", "NOT_FOUND");
  if (row.status === "closed" && input.reply) {
    throw new ApiError(409, "Kapalı talebe yanıt yazılamaz.", "SUPPORT_CLOSED");
  }
  updateSupportRequest({
    id,
    reply: input.reply ?? null,
    close: input.close === true,
    staffId: staff.id,
    at: now.toISOString(),
  });
  try {
    if (input.reply) {
      insertNotification({
        userId: row.user_id,
        type: "support_reply",
        title: "Destek yanıtı",
        body: `${input.reply.slice(0, 140)}${input.reply.length > 140 ? "…" : ""} — Tamamı: Yardım › Taleplerim.`,
      });
    } else if (row.status !== "closed") {
      insertNotification({
        userId: row.user_id,
        type: "support_closed",
        title: "Destek talebin kapatıldı",
        body: "Talebin çözüldü olarak kapatıldı. Sorun sürerse Yardım sayfasından yeni talep açabilirsin.",
      });
    }
  } catch (e) {
    logger.error({ err: e }, "Destek bildirimi yazılamadı.");
  }
  return toStaffItem(getSupportRequest(id)!);
}
