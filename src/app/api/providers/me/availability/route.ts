import { z } from "zod";
import { fail, ok } from "@/lib/http/response";
import { parseBody } from "@/lib/validation/parse";
import { slotCreateSchema } from "@/lib/validation/provider.schema";
import { requireAuth } from "@/lib/auth/middleware";
import { addMyAvailability, listMyAvailability } from "@/lib/services/providerService";
import { listMyPickupHours, saveMyPickupHours } from "@/lib/services/providerCapacityService";

export const dynamic = "force-dynamic";

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Saat SS:dd olmalı.");

const pickupHoursSchema = z.object({
  hours: z
    .array(
      z.object({
        dayOfWeek: z.number().int().min(1, "Geçersiz gün.").max(7, "Geçersiz gün."),
        startTime: hhmm,
        endTime: hhmm,
      }),
    )
    .min(1, "En az bir gün için alım saati yaz.")
    .max(7, "Haftada en fazla 7 gün."),
});

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req, "provider");
    return ok({ availability: listMyAvailability(user), hours: listMyPickupHours(user) });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req, "provider");
    const body = await parseBody(req, slotCreateSchema);
    return ok({ slot: addMyAvailability(user, body) }, 201);
  } catch (e) {
    return fail(e);
  }
}

/** Alım saatlerini topluca değiştirir (gün başına tek aralık, 1=Pzt … 7=Paz). */
export async function PUT(req: Request) {
  try {
    const user = await requireAuth(req, "provider");
    const body = await parseBody(req, pickupHoursSchema);
    return ok({ hours: saveMyPickupHours(user, body.hours) });
  } catch (e) {
    return fail(e);
  }
}
