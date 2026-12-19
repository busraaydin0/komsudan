import { fail, ok } from "@/lib/http/response";
import { buildProviderCalendarDays, computeDeliveryDay } from "@/lib/services/calendarService";
import { expireStaleRequests } from "@/lib/services/expireOrdersService";
import { LAUNDRY_PACKAGE_IDS, type LaundryPackageId } from "@/lib/laundry/packages";
import { LAUNDRY_SIZES, parseAddonKey, type LaundrySize, type OrderAddonLine } from "@/lib/laundryModel";
import { ApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HMM_RE = /^\d{2}:\d{2}$/;

/** `yorgan_tek:1,battaniye_cift:2` */
function parseAddons(raw: string | null): OrderAddonLine[] {
  if (!raw) return [];
  const out: OrderAddonLine[] = [];
  for (const part of raw.split(",")) {
    const [key, qtyRaw] = part.split(":");
    const parsed = key ? parseAddonKey(key) : null;
    const qty = Number(qtyRaw ?? "1");
    if (parsed && Number.isInteger(qty) && qty > 0 && qty <= 10) out.push({ ...parsed, qty });
  }
  return out;
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    expireStaleRequests();
    const { id } = await ctx.params;
    const url = new URL(req.url);
    const q = url.searchParams;
    const express = q.get("express") === "1" || q.get("express") === "true";

    // Teslim modu: sistem teslim gününü hesaplar, yalnız o günün pencereleri döner (BR-017).
    const pickupDate = q.get("pickupDate");
    if (pickupDate) {
      const windowStart = q.get("windowStart") ?? "";
      const windowEnd = q.get("windowEnd") ?? undefined;
      const packageId = q.get("packageId") ?? "";
      const size = q.get("size") ?? "";
      if (
        !DATE_RE.test(pickupDate) ||
        !HMM_RE.test(windowStart) ||
        (windowEnd != null && !HMM_RE.test(windowEnd)) ||
        !(LAUNDRY_PACKAGE_IDS as readonly string[]).includes(packageId) ||
        !(LAUNDRY_SIZES as readonly string[]).includes(size)
      ) {
        throw new ApiError(400, "Takvim parametreleri geçersiz.", "VALIDATION_ERROR");
      }
      const result = computeDeliveryDay(id, {
        pickupDate,
        windowStart,
        windowEnd,
        packageId: packageId as LaundryPackageId,
        size: size as LaundrySize,
        addons: parseAddons(q.get("addons")),
        express,
      });
      if (!result.ok) {
        return ok({ days: [], windows: [], deliveryDate: null, reason: result.reason });
      }
      const days = [{ date: result.deliveryDate, status: "ok", reason: null, windows: result.windows }];
      return ok({ days, windows: result.windows, deliveryDate: result.deliveryDate, reason: null });
    }

    const unitsRaw = q.get("units");
    const neededUnits = unitsRaw && /^\d+$/.test(unitsRaw) ? Number(unitsRaw) : undefined;
    const days = buildProviderCalendarDays(id, new Date(), express, neededUnits);
    const windows = days.flatMap((d) => d.windows);
    return ok({ days, windows });
  } catch (e) {
    return fail(e);
  }
}
