import { ApiError } from "@/lib/errors";
import type { AuthUser } from "@/lib/auth/types";
import { assertStaffAdmin } from "@/lib/auth/staff";
import { countSupportRequestsSince, insertSupportRequest, listSupportRequests } from "@/lib/db/support";
import { maskPhone } from "@/lib/phone";
import { parseValue } from "@/lib/validation/parse";
import { supportRequestSchema } from "@/lib/validation/support.schema";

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
  userName: string;
  userPhone: string;
};

export function listSupportRequestsForStaff(user: AuthUser): SupportRequestItem[] {
  assertStaffAdmin(user);
  return listSupportRequests().map((r) => ({
    id: r.id,
    topic: r.topic,
    message: r.message,
    orderCode: r.order_code,
    status: r.status,
    createdAt: r.created_at,
    userName: r.user_name ?? "Adsız kullanıcı",
    userPhone: r.user_phone && !r.user_phone.startsWith("deleted:") ? maskPhone(r.user_phone) : "—",
  }));
}
