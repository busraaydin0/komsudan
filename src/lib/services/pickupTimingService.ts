import { getAppointment } from "@/lib/db/appointments";
import type { OrderRow } from "@/lib/db/orders";
import { formatDeliveryDayTr, isoDateInIstanbul } from "@/lib/capacity/istanbul";
import { ApiError } from "@/lib/errors";

/** Kodsuz teslim, teslim gününden önce bildirilemez (O15). */
export function assertDeliveryDayReached(
  row: Pick<OrderRow, "id" | "promised_delivery_date">,
  nowMs = Date.now(),
) {
  const day = getAppointment(row.id, "delivery")?.date ?? row.promised_delivery_date;
  if (!day) return;
  if (isoDateInIstanbul(new Date(nowMs)) >= day) return;
  throw new ApiError(
    409,
    `Kodsuz teslim, teslim gününden (${formatDeliveryDayTr(day)}) önce bildirilemez. Müşteriyle mesajlaşıp teslim kodunu al.`,
    "DELIVERY_TOO_EARLY",
  );
}
